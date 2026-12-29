import { promisify } from "node:util";
import { spawn, execFile } from "node:child_process";
import { isAbsolute, join, delimiter, resolve } from "node:path";
import { homedir } from "node:os";
import { access, constants, readdir } from "node:fs/promises";
import { readRows, type Snapshot } from "./quota.js";

type Dict = Record<string, unknown>;
const obj = (x: unknown): Dict =>
  x && typeof x === "object" ? (x as Dict) : {};
export function codexRows(data: unknown) {
  const raw = obj(data),
    bucket = obj(obj(raw.rateLimitsByLimitId).codex ?? raw.rateLimits);
  if (bucket.limitId && bucket.limitId !== "codex") return [];
  function window(v: unknown) {
    const w = obj(v);
    return {
      used_percent: w.usedPercent,
      window_minutes: w.windowDurationMins,
      resets_at: w.resetsAt,
    };
  }
  return readRows({
    primary: window(bucket.primary),
    secondary: window(bucket.secondary),
    credits: bucket.credits,
  });
}
async function executable() {
  const win = process.platform === "win32";
  const dirs = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((p) => isAbsolute(p) && resolve(p) !== process.cwd());
  const candidates: string[] = [];
  if (win) {
    const packages = join(
      process.env.ProgramFiles ?? "C:\\Program Files",
      "WindowsApps",
    );
    // WindowsApps may deny enumeration even for the interactive package owner.
    const sys = process.env.SystemRoot;
    if (sys && isAbsolute(sys)) {
      try {
        const ps = join(
          sys,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        );
        const result = await promisify(execFile)(
          ps,
          [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-AppxPackage -Name OpenAI.Codex | Where-Object PublisherId -eq '2p2nqsd0c76g0' | Select-Object -First 1).InstallLocation",
          ],
          { windowsHide: true, timeout: 4500 },
        );
        const path = result.stdout.trim();
        if (
          isAbsolute(path) &&
          /\\OpenAI\.Codex_[\d.]+_(x64|arm64)__2p2nqsd0c76g0$/i.test(path)
        )
          candidates.push(join(path, "app", "resources", "codex.exe"));
      } catch {}
    }
    const names = await readdir(packages).catch(() => [] as string[]);
    for (const name of names
      .filter((n) =>
        /^OpenAI\.Codex_[\d.]+_(x64|arm64)__2p2nqsd0c76g0$/i.test(n),
      )
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true })))
      candidates.push(join(packages, name, "app", "resources", "codex.exe"));
  }
  if (process.platform === "darwin")
    candidates.push("/Applications/Codex.app/Contents/Resources/codex");
  for (const dir of dirs)
    candidates.push(join(dir, win ? "codex.exe" : "codex"));
  for (const path of candidates)
    try {
      await access(path, constants.X_OK);
      return path;
    } catch {}
  throw Error("missing");
}
// Asks the installed Codex CLI. Never open another application's credential files.
export async function readCodex(
  email: string,
  signal: AbortSignal,
): Promise<Snapshot> {
  const path = await executable();
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const child = spawn(path, ["app-server", "--listen", "stdio://"], {
      shell: false,
      windowsHide: true,
      cwd: homedir(),
      stdio: ["pipe", "pipe", "ignore"],
    });
    let done = false,
      buf = "",
      expected = 1,
      rows: Snapshot["rows"] = [];
    function finish(error?: string) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      child.stdin.destroy();
      child.stdout.destroy();
      child.kill();
      if (error) reject(Error(error));
      else resolve({ rows, source: "codex", checked: Date.now() });
    }
    const abort = () => finish("cancelled");
    const timeout = setTimeout(() => finish("timeout"), 15000);
    signal.addEventListener("abort", abort, { once: true });
    child.once("error", () => finish("missing"));
    child.once("exit", () => finish("closed"));
    child.stdin.on("error", () => finish("io"));
    child.stdout.on("error", () => finish("io"));
    function send(method: string, params: unknown, id?: number) {
      child.stdin.write(
        JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n",
      );
    }
    function handle(msg: Dict) {
      if (done || msg.id !== expected || msg.method) return;
      if (msg.error) {
        finish("unavailable");
        return;
      }
      const result = obj(msg.result);
      switch (expected++) {
        case 1:
          send("initialized", {});
          send("account/read", { refreshToken: false }, 2);
          break;
        case 2:
        case 4: {
          const account = obj(result.account);
          if (
            !email ||
            account.type !== "chatgpt" ||
            typeof account.email !== "string" ||
            account.email.trim().toLowerCase() !== email.trim().toLowerCase()
          ) {
            finish("mismatch");
            return;
          }
          if (msg.id === 2) send("account/rateLimits/read", {}, 3);
          else finish(rows.length ? undefined : "empty");
          break;
        }
        case 3:
          rows = codexRows(result);
          send("account/read", { refreshToken: false }, 4);
          break;
      }
    }
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (s: string) => {
      try {
        buf += s;
        if (buf.length > 2_000_000) return finish("size");
        let i;
        while (!done && (i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 1);
          if (line.trim()) handle(obj(JSON.parse(line)));
        }
      } catch {
        finish("format");
      }
    });
    send(
      "initialize",
      {
        clientInfo: {
          name: "dsh_chatgpt_usage",
          title: "DSH ChatGPT Usage",
          version: "0.2.2",
        },
        capabilities: {},
      },
      1,
    );
  });
}

import { readCodex } from "./codex.js";
import type { Snapshot } from "./quota.js";
import {
  createChatGPT,
  type ChatGPTClient,
  type ChatGPTModel,
} from "../vendor/siwc/index.js";
import { Adapter, Starting, route, safeError } from "./adapter.js";
import { vault } from "./vault.js";
import { followModel, type Web } from "./search.js";
import { filePrefs, hiddenList, memoryPrefs, type Choices } from "./prefs.js";
import { mount, type Host } from "./mount.js";
import { homedir } from "node:os";
import { join } from "node:path";
export const name = "dsh-chatgpt-oauth";
// "connection" only exists where DSH serves a browser UI; mount() handles both.
export const inject = ["llm"];
type Auth = ChatGPTClient & { hostToken(signal: AbortSignal): Promise<string> };
type Peer = { principal?: { kind?: string } };
type Registration = (() => void) & { replace?(routes: string[]): void };
const minute = 60_000;
export type Context = {
  llm: {
    registerAdapter(
      routes: string[],
      adapter: Adapter | Starting,
    ): Registration;
  };
  connection: {
    allowsRemoteAuthorities?: boolean;
    fetch?: {
      register(route: {
        path: string;
        methods: ["POST"];
        requestBody: "buffered";
        fetch(request: Request): Promise<Response>;
      }): unknown;
    };
    rpc: {
      handle(
        channel: string,
        handler: (
          op: string,
          input: unknown,
          signal: AbortSignal,
          peer?: Peer,
        ) => Promise<unknown>,
        options: { authority: "loopback" },
      ): unknown;
    };
  };
  effect(fn: () => () => void): void;
  inject?(
    services: string[],
    fn: (ctx: Context & { web: Web }) => void,
  ): unknown;
};
export function install(
  ctx: Context,
  auth: Auth,
  prefs = memoryPrefs(),
  read = readCodex,
) {
  let active: Adapter | undefined, registration: Registration | undefined;
  let hidden = new Set<string>();
  let web: Web | undefined,
    searching = false,
    fast = false;
  let busy = "",
    error = "",
    disposed = false;
  const lifetime = new AbortController();
  const starting = Promise.withResolvers<Adapter>();
  starting.promise.catch(() => {});
  const loaded = prefs
    .read()
    .then((saved) => {
      hidden = new Set(saved.hidden);
      searching = saved.search;
      fast = saved.fast;
    })
    .catch(() =>
      console.warn("[dsh-chatgpt] model selection unreadable, showing all"),
    );
  let codex: Snapshot | undefined,
    codexNotice = "",
    nextRead = 0,
    reading = false;
  function clear() {
    codex = undefined;
    codexNotice = "";
    nextRead = 0;
    reading = false;
    active?.stop.abort();
    active = undefined;
    registration?.();
    registration = undefined;
    web?.emitProvidersChanged?.();
  }
  function publish(models: ChatGPTModel[]) {
    if (disposed) return;
    clear();
    if (!models.length) {
      error = "当前账号没有可用模型。";
      return;
    }
    const adapter = new Adapter(models, (s) => auth.hostToken(s));
    adapter.hidden = hidden;
    adapter.fast = fast;
    registration = ctx.llm.registerAdapter([route], adapter);
    active = adapter;
    starting.resolve(adapter);
    // DSH re-checks which agents can search only when told.
    web?.emitProvidersChanged?.();
  }
  const save = (change: Partial<Choices>) =>
    prefs.write({ hidden: [...hidden], search: searching, fast, ...change });
  async function selectModels(next: string[]) {
    await save({ hidden: next });
    hidden = new Set(next);
    if (!active || !registration) return;
    // Re-announce the same adapter: running requests and quota data survive.
    active.hidden = hidden;
    if (registration.replace) registration.replace([route]);
    else {
      registration();
      registration = ctx.llm.registerAdapter([route], active);
    }
  }
  async function selectSearch(next: boolean) {
    await save({ search: next });
    searching = next;
    web?.emitProvidersChanged?.();
  }
  async function selectFast(next: boolean) {
    await save({ fast: next });
    fast = next;
    if (active) active.fast = next;
  }
  // Driven by the visible meter's polling, so nothing runs while DSH is hidden.
  function readCodexIfDue(adapter: Adapter) {
    if (reading || Date.now() < nextRead) return;
    reading = true;
    void (async () => {
      const session = await auth.getSession();
      if (!session.sharing || !session.identity?.email) throw Error("mismatch");
      return read(session.identity.email, adapter.stop.signal);
    })()
      .then(
        (result) => {
          if (adapter !== active) return;
          codex = result;
          codexNotice = "";
          nextRead = Date.now() + minute;
        },
        (err) => {
          if (adapter !== active) return;
          const permanent = (
            {
              mismatch: "本机 Codex 未登录或账号不一致，无法读取余量",
              missing: "未找到 Codex CLI，无法读取余量",
            } as Record<string, string>
          )[err?.message];
          // A transient failure keeps the last good numbers until they expire.
          if (permanent) codex = undefined;
          codexNotice = permanent ?? "暂时无法读取余量，稍后自动重试";
          nextRead = Date.now() + (permanent ? 5 : 1) * minute;
        },
      )
      .finally(() => {
        if (adapter === active) reading = false;
      });
  }
  async function refresh() {
    await loaded;
    const session = await auth.getSession();
    if (!session.sharing) {
      clear();
      return;
    }
    publish(
      await auth.listModels({
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(30000)]),
      }),
    );
  }
  function start(op: string, fn: () => Promise<void>): Promise<void> {
    if (busy || disposed) return Promise.resolve();
    busy = op;
    error = "";
    return fn()
      .catch((e) => {
        error = safeError(e);
      })
      .finally(() => {
        busy = "";
      });
  }
  async function rpc(
    op: string,
    input: unknown,
    _signal: AbortSignal,
    peer?: Peer,
  ) {
    if (
      (peer && peer.principal?.kind !== "owner") ||
      ctx.connection.allowsRemoteAuthorities === true
    )
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "仅限本地个人 DSH", details: {} },
      };
    if (op === "quota") {
      const adapter = active;
      if (!adapter) return { ok: true, value: { connected: false, rows: [] } };
      const now = Date.now();
      let snapshot: Snapshot = adapter.quota.snapshot();
      if (!snapshot.blocked && !snapshot.rows.length) {
        readCodexIfDue(adapter);
        const rows =
          codex?.checked && now - codex.checked < 15 * minute
            ? codex.rows.filter((r) => !r.reset || r.reset > now)
            : [];
        if (rows.length) snapshot = { ...codex, rows };
      }
      return {
        ok: true,
        value: {
          ...snapshot,
          connected: true,
          notice:
            snapshot.blocked || snapshot.rows.length
              ? ""
              : reading
                ? "正在读取余量…"
                : codexNotice,
        },
      };
    }
    if (op === "models") {
      const next = hiddenList((input as { hidden?: unknown } | null)?.hidden);
      if (!next)
        return {
          ok: false,
          error: { code: "INVALID", message: "模型选择无效", details: {} },
        };
      await loaded;
      error = "";
      try {
        await selectModels(next);
      } catch {
        error = "无法保存模型选择，请检查配置目录权限。";
      }
    }
    if (op === "search" || op === "fast") {
      const next = (input as { enabled?: unknown } | null)?.enabled;
      if (typeof next !== "boolean")
        return {
          ok: false,
          error: { code: "INVALID", message: "开关状态无效", details: {} },
        };
      await loaded;
      error = "";
      try {
        await (op === "fast" ? selectFast : selectSearch)(next);
      } catch {
        error = "无法保存设置，请检查配置目录权限。";
      }
    }
    if (op === "cancel") auth.cancelSignIn();
    if (op === "refresh") void start(op, refresh);
    if (op === "login" || op === "switch")
      void start(op, async () => {
        clear();
        try {
          if (op === "switch") await auth.disconnect();
          await auth.signIn({
            newProfile: op === "switch",
            reconsent: true,
            signal: lifetime.signal,
          });
        } finally {
          await refresh();
        }
      });
    if (op === "logout")
      void start(op, async () => {
        clear();
        await auth.disconnect();
        if ((await auth.getSession()).error)
          error = "本地已退出，请在 ChatGPT 设置中检查远程授权。";
      });
    try {
      const session = await auth.getSession();
      return {
        ok: true,
        value: {
          busy,
          error: error || (session.error ? safeError(session.error) : ""),
          status: session.status,
          sharing: session.sharing,
          email: session.identity?.email?.replace(/^(.).*@/, "$1***@"),
          models: active?.models ?? [],
          hidden: [...hidden],
          // Absent when this DSH has no web search to override.
          search: web && searching,
          // Absent when no model offers it.
          fast: active?.models.some((m) => m.fast) ? fast : undefined,
        },
      };
    } catch (e) {
      return {
        ok: true,
        value: {
          busy,
          error: safeError(e),
          status: "disconnected",
          models: [],
        },
      };
    }
  }
  // The desktop shell may not mount a WebServer. Exact /api routes are
  // owner-only in DSH and do not replace the shared Gateway interceptor.
  function mountRoutes() {
    const routes = ctx.connection.fetch;
    if (typeof routes?.register === "function") {
      for (const op of [
        "status",
        "login",
        "switch",
        "cancel",
        "logout",
        "refresh",
        "models",
        "search",
        "fast",
        "quota",
      ]) {
        const endpoint = "dsh-chatgpt/" + op;
        routes.register({
          path: "/api/" + endpoint,
          methods: ["POST"],
          requestBody: "buffered",
          async fetch(request) {
            if (
              request.method !== "POST" ||
              request.headers.get("content-type")?.split(";")[0].trim() !==
                "application/json"
            )
              return new Response(null, { status: 415 });
            const msg = await request.json().catch(() => null);
            if (
              msg?.type !== "client-request" ||
              msg.method !== endpoint ||
              typeof msg.rpcId !== "string" ||
              msg.rpcId.length > 128
            )
              return new Response(null, { status: 400 });
            const result = await rpc(op, msg.payload, request.signal).catch(
              () => ({
                ok: false,
                error: {
                  code: "UNAVAILABLE",
                  message: "插件暂不可用",
                  details: {},
                },
              }),
            );
            return Response.json(
              { type: "server-response", rpcId: msg.rpcId, result },
              { headers: { "cache-control": "no-store" } },
            );
          },
        });
      }
    } else
      ctx.connection.rpc.handle("/dsh-chatgpt", rpc, { authority: "loopback" });
  }
  try {
    mountRoutes();
  } catch {
    console.warn("[dsh-chatgpt] settings transport unavailable");
  }
  // DSH may run without web tools, or mount them later.
  ctx.inject?.(["web"], (scope) => {
    scope.effect(() => {
      const service = scope.web;
      const restore = followModel(service, () => {
        const adapter = searching ? active : undefined;
        return adapter && ((r, s) => adapter.search(r, s));
      });
      if (!restore) return () => {};
      web = service;
      service.emitProvidersChanged?.();
      return () => {
        restore();
        if (web === service) web = undefined;
      };
    });
  });
  ctx.effect(() => () => {
    disposed = true;
    lifetime.abort();
    auth.cancelSignIn();
    clear();
  });
  // Settles once the first model listing finished, whether or not it succeeded.
  if (ctx.connection.allowsRemoteAuthorities)
    return Promise.resolve({ connected: false, error });
  registration = ctx.llm.registerAdapter(
    [route],
    new Starting(starting.promise),
  );
  return start("refresh", refresh).then(() => {
    if (!active) {
      clear();
      starting.reject(Error(error || "请在 设置 → ChatGPT 中登录。"));
    }
    return { connected: !!active, error };
  });
}
function run(ctx: Context) {
  return install(
    ctx,
    createChatGPT({
      appId: name,
      appName: "DSH ChatGPT Connector",
      redirectPort: 0,
      sendHostId: true,
      credentialEncryption: vault(),
    }),
    filePrefs(join(homedir(), ".config", name)),
  );
}
export function apply(ctx: Host) {
  mount(ctx, run);
}

export { mount };

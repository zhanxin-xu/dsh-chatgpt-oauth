import type { Context } from "./index.js";
import type { Web } from "./search.js";

type Result = { connected: boolean; error: string };
type Run = (ctx: Context) => Promise<Result>;
/** The parts of DSH's Cordis context needed to pick a mode. */
export type Host = Pick<Context, "llm" | "effect"> & {
  get(name: "connection"): Context["connection"] | undefined;
  get(
    name: "appReady",
  ): { onReady(listener: () => void): () => void } | undefined;
  inject(services: string[], callback: (ctx: Context) => void): unknown;
  on(
    event: "agent/created",
    listener: (event: { signal?: AbortSignal }) => Promise<void> | undefined,
  ): unknown;
};

/**
 * Web and desktop profiles provide "connection", which carries the settings
 * page and the remote-access check. Terminal profiles (acp, tui, headless)
 * never do. Cordis has no optional dependencies, so the absence is only certain
 * once DSH reports that every entry has booted.
 */
export function mount(ctx: Host, run: Run, patience = 5000) {
  let stop: (() => void) | undefined;
  let settle!: () => void;
  const settled = new Promise<void>((r) => (settle = r));
  const stopTerminal = () => {
    stop?.();
    stop = undefined;
  };

  ctx.inject(["llm", "connection"], (host) => {
    // The remote-access check of a late connection replaces the terminal mode.
    stopTerminal();
    settle();
    void run(host);
  });

  const ready = ctx.get("appReady");
  // Without the signal (old DSH) keep the previous web-only behaviour.
  if (!ready) return;

  // A client may open its first session while models are still being listed and
  // reads the model list only once, so hold that session back for a moment.
  ctx.on("agent/created", ({ signal }) => {
    if (ctx.get("connection") || signal?.aborted) return;
    return new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", done);
        resolve();
      };
      const timer = setTimeout(done, patience);
      signal?.addEventListener("abort", done, { once: true });
      void settled.then(done);
    });
  });

  ctx.effect(() => {
    const off = ready.onReady(() => {
      if (ctx.get("connection")) return settle();
      void run({
        llm: ctx.llm,
        connection: { rpc: { handle() {} } },
        // Web search follows the saved switch here too.
        inject: (services, fn) =>
          ctx.inject(services, (scope) => fn(scope as Context & { web: Web })),
        effect: (fn) => {
          stop = fn();
        },
      }).then(({ connected, error }) => {
        settle();
        // stdout may carry ACP, and a full-screen TUI owns the terminal.
        if (!connected && !process.stdout.isTTY)
          console.warn(
            "[dsh-chatgpt] " +
              (error || "未登录，请先在网页版或桌面端的 设置 → ChatGPT 登录。"),
          );
      });
    });
    return () => {
      off();
      stopTerminal();
      settle();
    };
  });
}

import { readCodex } from "./codex.js";
import type { Snapshot } from "./quota.js";
import {
  createChatGPT,
  type ChatGPTClient,
  type ChatGPTModel,
} from "../vendor/siwc/index.js";
import { Adapter, route, safeError } from "./adapter.js";
import { vault } from "./vault.js";
export const name = "dsh-chatgpt-oauth";
export const inject = ["llm", "connection"];
type Auth = ChatGPTClient & { hostToken(signal: AbortSignal): Promise<string> };
type Peer = { principal?: { kind?: string } };
type Context = {
  llm: { registerAdapter(routes: string[], adapter: Adapter): () => void };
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
};
export function install(ctx: Context, auth: Auth) {
  let active: Adapter | undefined, unregister: (() => void) | undefined;
  let busy = "",
    error = "",
    disposed = false;
  const lifetime = new AbortController();
  let extra: Snapshot | undefined,
    lastAttempt = 0,
    reading = false;
  function clear() {
    extra = undefined;
    lastAttempt = 0;
    reading = false;
    active?.stop.abort();
    active = undefined;
    unregister?.();
    unregister = undefined;
  }
  function publish(models: ChatGPTModel[]) {
    if (disposed) return;
    clear();
    if (!models.length) {
      error = "当前账号没有可用模型。";
      return;
    }
    const adapter = new Adapter(models, (s) => auth.hostToken(s));
    unregister = ctx.llm.registerAdapter([route], adapter);
    active = adapter;
  }
  async function refresh() {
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
  function start(op: string, fn: () => Promise<void>) {
    if (busy || disposed) return;
    busy = op;
    error = "";
    void fn()
      .catch((e) => {
        error = safeError(e);
      })
      .finally(() => {
        busy = "";
      });
  }
  async function rpc(
    op: string,
    _: unknown,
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
    if (op === "quota" || op === "codex-usage") {
      const adapter = active;
      if (!adapter) return { ok: true, value: { connected: false, rows: [] } };
      if (
        op === "codex-usage" &&
        !reading &&
        Date.now() - lastAttempt > 30000
      ) {
        lastAttempt = Date.now();
        reading = true;
        void (async () => {
          const session = await auth.getSession();
          if (adapter !== active) return;
          if (!session.sharing || !session.identity?.email)
            throw Error("mismatch");
          const result = await readCodex(
            session.identity.email,
            adapter.stop.signal,
          );
          if (adapter === active) extra = result;
        })()
          .catch((err) => {
            if (adapter !== active) return;
            const reason = err?.message;
            extra = {
              rows: [],
              notice:
                reason === "mismatch"
                  ? "无法确认两个账号的邮箱一致"
                  : reason === "missing"
                    ? "未找到可运行的 Codex CLI"
                    : "暂时无法读取 Codex 额度",
            };
          })
          .finally(() => {
            if (adapter === active) reading = false;
          });
      }
      const native = adapter.quota.snapshot();
      const other =
        extra?.checked && Date.now() - extra.checked < 900000
          ? extra.rows.filter((r) => !r.reset || r.reset > Date.now())
          : [];
      const snapshot: Snapshot =
        !native.blocked && !native.rows.length && other.length
          ? { ...extra, rows: other }
          : native;
      return {
        ok: true,
        value: {
          ...snapshot,
          connected: true,
          usage: adapter.quota.totals(),
          notice: reading ? "正在核对账号并读取…" : extra?.notice,
        },
      };
    }
    if (op === "cancel") auth.cancelSignIn();
    if (op === "refresh") start(op, refresh);
    if (op === "login" || op === "switch")
      start(op, async () => {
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
      start(op, async () => {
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
        "quota",
        "codex-usage",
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
            const result = await rpc(op, {}, request.signal).catch(() => ({
              ok: false,
              error: {
                code: "UNAVAILABLE",
                message: "插件暂不可用",
                details: {},
              },
            }));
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
  ctx.effect(() => () => {
    disposed = true;
    lifetime.abort();
    auth.cancelSignIn();
    clear();
  });
  if (!ctx.connection.allowsRemoteAuthorities) start("refresh", refresh);
}
export function apply(ctx: Context) {
  install(
    ctx,
    createChatGPT({
      appId: name,
      appName: "DSH ChatGPT Connector",
      redirectPort: 0,
      sendHostId: true,
      credentialEncryption: vault(),
    }),
  );
}

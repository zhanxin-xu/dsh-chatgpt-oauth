import { ProtectedRing as Ring } from "./meter.js";
import type { Snapshot } from "./quota.js";
import { FastButton, type Directory, type FastState } from "./fast.js";
import * as React from "react";
export const inject = ["slots", "connection"];
type State = {
  busy?: string;
  error?: string;
  status?: string;
  email?: string;
  sharing?: boolean;
  models: { slug: string; displayName: string }[];
  hidden?: string[];
  search?: boolean;
};
interface Client {
  inject?(
    services: string[],
    fn: (ctx: {
      slots: Client["slots"];
      modelDirectories: {
        directoryFor(session: string): { store: Directory };
      };
    }) => void,
  ): unknown;
  slots: {
    inject(name: string, fn: () => unknown): void;
    register(
      options: object,
      component:
        | React.ComponentType<React.ComponentProps<typeof Ring>>
        | React.ComponentType<React.ComponentProps<typeof FastButton>>
        | React.ComponentType,
    ): unknown;
  };
  connection: {
    rpc: {
      call(
        channel: string,
        op: string,
        payload: object,
      ): Promise<{ ok: boolean; value: State }>;
    };
  };
}
const border = "1px solid color-mix(in srgb,currentColor 14%,transparent)";
const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 10,
};
const styles = `
.dsh-chatgpt-dot{flex:none;width:7px;height:7px;border-radius:50%;corner-shape:round;background:color-mix(in srgb,currentColor 35%,transparent)}
.dsh-chatgpt-dot[data-on]{background:#22a06b}
.dsh-chatgpt-quiet{flex:none;border:0;border-radius:8px;padding:5px 12px;font:inherit;font-size:13px;color:inherit;background:color-mix(in srgb,currentColor 7%,transparent);cursor:pointer;transition:background .15s}
.dsh-chatgpt-quiet:hover:not(:disabled){background:color-mix(in srgb,currentColor 13%,transparent)}
.dsh-chatgpt-quiet:disabled{opacity:.5;cursor:default}
.dsh-chatgpt-quiet:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-chatgpt-fold{flex:1;display:flex;align-items:center;gap:10px;min-width:0;border:0;border-radius:8px;padding:5px 2px;font:inherit;color:inherit;text-align:left;background:none;cursor:pointer}
.dsh-chatgpt-fold svg{flex:none;opacity:.6;transition:transform .15s}
.dsh-chatgpt-fold[aria-expanded=true] svg{transform:rotate(90deg)}
.dsh-chatgpt-fold:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-chatgpt-chip{border-radius:8px;padding:3px 10px;font-size:13px;overflow-wrap:anywhere;background:color-mix(in srgb,currentColor 7%,transparent)}
.dsh-chatgpt-switch{appearance:none;flex:none;box-sizing:border-box;width:36px;height:20px;margin:4px 0 0;padding:2px;border-radius:10px;corner-shape:round;background:color-mix(in srgb,currentColor 28%,transparent);cursor:pointer;transition:background .15s}
.dsh-chatgpt-switch::before{content:"";display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:white;transition:transform .15s}
.dsh-chatgpt-switch:checked{background:#12634f}
.dsh-chatgpt-switch:checked::before{transform:translateX(16px)}
.dsh-chatgpt-switch:focus-visible{outline:2px solid currentColor;outline-offset:2px}
`;
export function apply(ctx: Client) {
  const rpc = ctx.connection.rpc;
  let channel: "shared" | "legacy" | undefined;
  // Probe only a read operation. Never retry a login or logout on a second transport.
  const send = (kind: "shared" | "legacy", op: string, payload = {}) =>
    kind === "shared"
      ? rpc.call("/api", "dsh-chatgpt/" + op, payload)
      : rpc.call("/dsh-chatgpt", op, payload);
  async function call(op: string, payload = {}) {
    if (channel) return send(channel, op, payload);
    const probe = op === "quota" ? "quota" : "status";
    let result;
    try {
      result = await send("shared", probe);
      channel = "shared";
    } catch {
      result = await send("legacy", probe);
      channel = "legacy";
    }
    return op === probe || !result.ok ? result : send(channel, op, payload);
  }
  const load = async () => {
    const r = await call("quota");
    if (!r.ok || !Array.isArray((r.value as unknown as Snapshot)?.rows))
      throw Error("quota unavailable");
    return r.value as unknown as Snapshot;
  };
  function mountRing() {
    return ctx.slots.inject("shell.overlay", () =>
      ctx.slots.register(
        {
          name: "shell.overlay",
          id: "dsh-chatgpt-usage",
          inject: () => ({ load }),
        },
        Ring,
      ),
    );
  }
  // Only a DSH that tells which model a conversation uses can offer this.
  function mountFast() {
    ctx.inject?.(["slots", "modelDirectories"], (scope) => {
      scope.slots.inject("conversation.input.right", () =>
        scope.slots.register(
          {
            name: "conversation.input.right",
            id: "dsh-chatgpt-fast",
            order: 100,
            inject: (session: string) => ({
              directory: scope.modelDirectories.directoryFor(session).store,
              call: async (op: string, payload?: object) => {
                const r = await call(op, payload);
                if (!r.ok) throw Error("rejected");
                return r.value as FastState;
              },
            }),
          },
          FastButton,
        ),
      );
    });
  }
  function Page() {
    const [s, set] = React.useState<State>({ busy: "init", models: [] });
    const [consent, agree] = React.useState(false);
    const [waiting, wait] = React.useState(false);
    const serial = React.useRef(0);
    async function run(op: string, payload = {}) {
      const id = ++serial.current;
      wait(true);
      try {
        const result = await call(op, payload);
        if (id === serial.current)
          set(
            result.ok
              ? result.value
              : {
                  models: [],
                  error: "仅允许本机个人环境。请检查 DSH 连接权限。",
                },
          );
      } catch {
        // A failed action says nothing about the connection, so keep the page.
        if (id === serial.current)
          set(
            s.status
              ? {
                  ...s,
                  busy: "",
                  error:
                    "操作没有成功。如果刚更新过插件，请完全退出并重新打开 DSH。",
                }
              : { models: [], error: "连接失败，请确认插件已在本机启用。" },
          );
      } finally {
        if (id === serial.current) wait(false);
      }
    }
    React.useEffect(() => {
      void run("status");
      return () => {
        serial.current++;
      };
    }, []);
    React.useEffect(() => {
      if (!s.busy || waiting) return;
      const timer = setTimeout(() => void run("status"), 900);
      return () => clearTimeout(timer);
    }, [s, waiting]);
    const button = (
      op: string,
      label: string,
      primary = false,
      disabled = false,
    ) => (
      <button
        type="button"
        disabled={waiting || disabled}
        onClick={() => void run(op)}
        style={{
          border,
          borderRadius: 9,
          font: "inherit",
          fontWeight: 500,
          padding: "9px 15px",
          background: primary ? "#12634f" : "transparent",
          color: primary ? "white" : "inherit",
          cursor: "pointer",
          opacity: waiting || disabled ? 0.55 : 1,
        }}
      >
        {label}
      </button>
    );
    const quiet = (op: string, label: string) => (
      <button
        type="button"
        className="dsh-chatgpt-quiet"
        disabled={waiting || !!s.busy}
        onClick={() => void run(op)}
      >
        {label}
      </button>
    );
    const [open, setOpen] = React.useState(false);
    const dialog = React.useRef<HTMLDialogElement>(null);
    React.useEffect(() => {
      if (s.sharing && !s.busy && dialog.current && !dialog.current.open) {
        try {
          if (localStorage.getItem("dsh-chatgpt.welcome")) return;
        } catch {}
        dialog.current.showModal();
      }
    }, [s.sharing, s.busy]);
    const login = s.busy === "login" || s.busy === "switch";
    const connected = s.status === "connected" && s.sharing;
    const hidden = new Set(s.hidden);
    const selected = s.models.filter((m) => !hidden.has(m.slug)).length;
    const all = selected > 0 && selected === s.models.length;
    function select(slugs: string[], show: boolean) {
      // One save at a time, so a slow response cannot undo a later click.
      if (waiting) return;
      for (const slug of slugs)
        if (show) hidden.delete(slug);
        else hidden.add(slug);
      const next = [...hidden];
      set({ ...s, hidden: next });
      void run("models", { hidden: next });
    }
    return (
      <section
        style={{
          maxWidth: 670,
          margin: "8px auto",
          fontSize: 14,
          lineHeight: 1.6,
          color: "var(--dsw-alias-label-primary,inherit)",
        }}
      >
        <dialog
          ref={dialog}
          style={{
            background: "var(--dsw-alias-bg-layer-2,Canvas)",
            color: "inherit",
            border,
            borderRadius: 16,
            padding: 24,
            maxWidth: 360,
          }}
          onClose={() => {
            try {
              localStorage.setItem("dsh-chatgpt.welcome", "yes");
            } catch {}
          }}
        >
          <strong>已启用 ChatGPT 套餐</strong>
          <p>
            使用此提供方时，符合条件的请求会消耗你的套餐额度。可在 ChatGPT
            设置中管理用量。
          </p>
          <form method="dialog">
            <button
              style={{
                padding: "8px 16px",
                borderRadius: 9,
                background: "#12634f",
                color: "white",
                border,
              }}
            >
              知道了
            </button>
          </form>
        </dialog>
        <h2 style={{ fontSize: 19, marginBottom: 4 }}>ChatGPT</h2>
        <p style={{ marginTop: 0, opacity: 0.76 }}>
          在 DSH 中使用你的 ChatGPT 套餐，额度与账号共享。
        </p>
        <style>{styles}</style>
        <div
          style={{
            border,
            borderRadius: 15,
            padding: "14px 20px",
            marginBlock: 20,
          }}
        >
          <div style={{ ...row, justifyContent: "space-between" }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ overflowWrap: "anywhere" }}>
                {s.email || "个人账号"}
              </strong>
              <small
                role="status"
                style={{ display: "flex", alignItems: "center", gap: 6 }}
              >
                <span
                  aria-hidden
                  className="dsh-chatgpt-dot"
                  data-on={(connected && !s.busy) || undefined}
                />
                <span style={{ opacity: 0.7 }}>
                  {login
                    ? "等待浏览器授权…"
                    : s.busy
                      ? "正在同步…"
                      : connected
                        ? "已连接"
                        : s.status === "connected"
                          ? "尚未授权额度"
                          : "未连接"}
                </span>
              </small>
            </div>
            {connected && !login && quiet("logout", "退出登录")}
          </div>
          {s.error && (
            <p
              role="alert"
              style={{ color: "var(--dsw-alias-state-error-primary,#c65a34)" }}
            >
              {s.error}
            </p>
          )}
          {login ? (
            <>
              <p>
                请在系统浏览器中完成授权，完成后自动返回。未打开时请取消并重试。
              </p>
              {button("cancel", "取消登录")}
            </>
          ) : s.busy || connected ? null : (
            <>
              <p>
                通过 OpenAI 官方页面授权，无需 API
                Key。所选对话、工具说明及执行结果会发送给 OpenAI。
              </p>
              <label style={{ display: "block", marginBottom: 16 }}>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => agree(e.target.checked)}
                />{" "}
                仅本人使用本机
                DSH。我允许本人发起的任务及其自动步骤（含标题、上下文压缩）使用套餐额度。
              </label>
              <div style={row}>
                {button("login", "使用 ChatGPT 继续", true, !consent)}
                {s.status !== "connected" &&
                  s.email &&
                  button("switch", "使用其他账号", false, !consent)}
                {s.status === "connected" && button("logout", "退出登录")}
              </div>
            </>
          )}
        </div>
        {connected && typeof s.search === "boolean" && (
          <label
            style={{
              ...row,
              flexWrap: "nowrap",
              alignItems: "flex-start",
              cursor: "pointer",
              border,
              borderRadius: 15,
              padding: "14px 20px",
              marginBlock: 20,
            }}
          >
            <span style={{ flex: 1 }}>
              <strong>使用 ChatGPT 订阅模型时，用 GPT 搜索</strong>
              <small style={{ display: "block", opacity: 0.7 }}>
                开启后会覆盖 DSH
                中设置的其他搜索，并消耗套餐额度。换成其他模型（包括用 API Key
                配置的 OpenAI 模型）时，自动恢复原来的搜索。
              </small>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={s.search}
              className="dsh-chatgpt-switch"
              onChange={(e) => {
                if (waiting) return;
                const enabled = e.currentTarget.checked;
                set({ ...s, search: enabled });
                void run("search", { enabled });
              }}
            />
          </label>
        )}
        {connected && (
          <>
            <div style={{ ...row, borderBottom: border, paddingBlock: 8 }}>
              <button
                type="button"
                className="dsh-chatgpt-fold"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
              >
                <svg
                  aria-hidden
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 2l4 4-4 4" />
                </svg>
                <strong>模型</strong>
                <small style={{ opacity: 0.68 }}>
                  已选 {selected} / {s.models.length}
                </small>
              </button>
              {quiet("refresh", "刷新模型")}
            </div>
            {!open && (
              <div style={{ ...row, gap: 8, paddingBlock: 12 }}>
                {s.models
                  .filter((m) => !hidden.has(m.slug))
                  .map((m) => (
                    <span key={m.slug} className="dsh-chatgpt-chip">
                      {m.displayName}
                    </span>
                  ))}
                {!selected && (
                  <small style={{ opacity: 0.68 }}>
                    没有选中的模型，展开后可勾选。
                  </small>
                )}
              </div>
            )}
            {open && s.models.length > 0 && (
              <>
                <label
                  style={{
                    ...row,
                    cursor: "pointer",
                    borderBottom: border,
                    paddingBlock: 12,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={all}
                    ref={(el) => {
                      if (el) el.indeterminate = selected > 0 && !all;
                    }}
                    onChange={() =>
                      select(
                        s.models.map((m) => m.slug),
                        !all,
                      )
                    }
                  />
                  <strong>全选</strong>
                </label>
                {s.models.map((m) => (
                  <label
                    key={m.slug}
                    style={{
                      ...row,
                      cursor: "pointer",
                      borderBottom: border,
                      paddingBlock: 12,
                      overflowWrap: "anywhere",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!hidden.has(m.slug)}
                      onChange={(e) =>
                        select([m.slug], e.currentTarget.checked)
                      }
                    />
                    <span style={{ flex: 1 }}>{m.displayName}</span>
                    <small style={{ opacity: 0.68 }}>{m.slug}</small>
                  </label>
                ))}
                <p style={{ fontSize: 12, opacity: 0.7 }}>
                  勾选的模型会出现在输入框模型选择器的「ChatGPT ·
                  订阅」下。账号新增的模型默认勾选。
                </p>
              </>
            )}
          </>
        )}
        <p>
          <a
            style={{ color: "inherit" }}
            href="https://chatgpt.com/settings/usage"
            target="_blank"
            rel="noreferrer"
          >
            管理 ChatGPT 用量 ↗
          </a>
        </p>
        <small style={{ opacity: 0.7 }}>
          仅用于个人本地会话。请勿连接共享机器人。退出后保留注册信息，方便再次登录。
        </small>
      </section>
    );
  }
  ctx.slots.inject("settings.section", () =>
    ctx.slots.register(
      {
        name: "settings.section",
        id: "dsh-chatgpt",
        order: 25,
        label: () => "ChatGPT",
      },
      Page,
    ),
  );
  try {
    mountRing();
  } catch {
    console.warn("[dsh-chatgpt] optional quota overlay unavailable");
  }
  try {
    mountFast();
  } catch {
    console.warn("[dsh-chatgpt] Fast switch unavailable");
  }
}

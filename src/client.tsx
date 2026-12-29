import { ProtectedRing as Ring } from "./meter.js";
import type { Snapshot } from "./quota.js";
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
};
interface Client {
  slots: {
    inject(name: string, fn: () => unknown): void;
    register(
      options: object,
      component:
        | React.ComponentType<React.ComponentProps<typeof Ring>>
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
    const all = selected === s.models.length;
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
        <div style={{ border, borderRadius: 15, padding: 20, marginBlock: 20 }}>
          <div style={{ ...row, justifyContent: "space-between" }}>
            <strong>{s.email || "个人账号"}</strong>
            <span role="status">
              {login
                ? "等待浏览器授权…"
                : s.busy
                  ? "正在同步…"
                  : connected
                    ? "● 已连接"
                    : s.status === "connected"
                      ? "尚未授权额度"
                      : "未连接"}
            </span>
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
          ) : s.busy ? null : connected ? (
            <>
              <p>在对话输入框的模型选择器中选择「ChatGPT · 订阅」。</p>
              <div style={row}>
                {button("refresh", "刷新模型", true)}
                {button("logout", "退出登录")}
              </div>
            </>
          ) : (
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
        {connected && s.models.length > 0 && (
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
              <strong style={{ flex: 1 }}>全选</strong>
              <small style={{ opacity: 0.68 }}>
                已选 {selected} / {s.models.length}
              </small>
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
                  onChange={(e) => select([m.slug], e.currentTarget.checked)}
                />
                <span style={{ flex: 1 }}>{m.displayName}</span>
                <small style={{ opacity: 0.68 }}>{m.slug}</small>
              </label>
            ))}
            <p style={{ fontSize: 12, opacity: 0.7 }}>
              只有勾选的模型会出现在模型选择器里。账号新增的模型默认勾选。
            </p>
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
}

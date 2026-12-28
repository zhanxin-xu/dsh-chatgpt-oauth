import { arcs } from "./arcs.js";
import * as React from "react";
import {
  shouldReadCodex,
  countdown,
  type Snapshot,
  type Limit,
} from "./quota.js";
import { usePosition } from "./position.js";
type Load = (codex?: boolean) => Promise<Snapshot>;
const surface: React.CSSProperties = {
  position: "fixed",
  inset: "auto",
  margin: 0,
  background: "var(--dsw-alias-bg-layer-2,Canvas)",
  color: "var(--dsw-alias-label-primary,CanvasText)",
  font: "500 13px/1.55 system-ui,sans-serif",
  border: "1px solid color-mix(in srgb,currentColor 13%,transparent)",
  boxShadow: "0 6px 25px #0002",
  borderRadius: 16,
  padding: 6,
  overflow: "visible",
  zIndex: 10000,
  boxSizing: "border-box",
};
const button: React.CSSProperties = {
  font: "inherit",
  color: "inherit",
  background: "transparent",
  border: 0,
  cursor: "pointer",
  padding: 0,
};
const highlight = "color-mix(in srgb,currentColor 8%,transparent)";
const divider = "1px solid color-mix(in srgb,currentColor 11%,transparent)";
const value = (r: Limit) =>
  r.remaining !== undefined
    ? "剩余 " +
      (r.remaining > 0 && r.remaining < 1
        ? "<1"
        : Number(r.remaining.toFixed(1))) +
      "%"
    : "额度：" + r.balance;

export function panelLeft(x: number, w: number, viewport: number) {
  return Math.max(6, Math.min(viewport - w - 6, x - w / 2));
}
class MeterBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
export function ProtectedRing(props: React.ComponentProps<typeof Ring>) {
  return (
    <MeterBoundary>
      <Ring {...props} />
    </MeterBoundary>
  );
}
export function Ring({ load }: { load: Load }) {
  const [state, set] = React.useState<Snapshot>({ rows: [] }),
    [now, clock] = React.useState(Date.now);
  const [mode, open] = React.useState<"closed" | "hover" | "detail">("closed");
  const [row, focus] = React.useState<number | null>(null);
  const [failed, fail] = React.useState(false);
  const ref = React.useRef<HTMLButtonElement>(null),
    panel = React.useRef<HTMLDivElement>(null),
    tip = React.useRef<HTMLSpanElement>(null);
  const seq = React.useRef(0);
  const [auto, setAuto] = React.useState(false);
  const enabled = React.useRef(false);
  const lastAttempt = React.useRef(0);
  const refresh = React.useCallback(
    async (codex = false) => {
      const id = ++seq.current;
      try {
        if (codex) lastAttempt.current = Date.now();
        let next = await load(codex);
        if (seq.current !== id) return;
        if (!next.connected && enabled.current) {
          enabled.current = false;
          setAuto(false);
        }
        if (
          !codex &&
          enabled.current &&
          document.visibilityState === "visible" &&
          shouldReadCodex(next, lastAttempt.current, Date.now())
        ) {
          lastAttempt.current = Date.now();
          next = await load(true);
        }
        if (seq.current === id) {
          set(next);
          fail(false);
          clock(Date.now());
        }
      } catch {
        if (seq.current === id) {
          fail(true);
          set({ rows: [] });
        }
      }
    },
    [load],
  );
  React.useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5000);
    return () => {
      seq.current++;
      clearInterval(timer);
    };
  }, [refresh]);
  function close() {
    focus(null);
    open("closed");
  }
  React.useEffect(() => {
    if (mode === "closed") return;
    const outside = (e: PointerEvent) => {
      if (
        !ref.current?.contains(e.target as Node) &&
        !panel.current?.contains(e.target as Node)
      )
        close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
    };
  }, [mode]);
  React.useLayoutEffect(() => {
    const el = panel.current,
      anchor = ref.current;
    if (!el || !anchor) return;
    if (el.showPopover && el.isConnected && !el.matches(":popover-open")) {
      try {
        el.showPopover();
      } catch {
        close();
        return;
      }
    }
    const a = anchor.getBoundingClientRect(),
      w = el.offsetWidth,
      h = el.offsetHeight;
    const left = panelLeft(a.left + a.width / 2, w, innerWidth);
    const top = Math.max(
      6,
      a.top > h + 12
        ? a.top - h - 8
        : Math.min(innerHeight - h - 6, a.bottom + 8),
    );
    el.style.left = left + "px";
    el.style.top = top + "px";
    const tt = tip.current;
    if (tt && row !== null) {
      const box = el
        .querySelector('[data-limit="' + row + '"]')
        ?.getBoundingClientRect();
      if (!box) return;
      const right = left + w + 10,
        other = left - tt.offsetWidth - 10;
      const x =
        right + tt.offsetWidth <= innerWidth - 6
          ? right
          : other >= 6
            ? other
            : Math.min(innerWidth - tt.offsetWidth - 6, left);
      const y =
        x === right || x === other
          ? box.top + (box.height - tt.offsetHeight) / 2
          : top - tt.offsetHeight - 5;
      tt.style.left = Math.max(6, x) + "px";
      tt.style.top = Math.max(5, y) + "px";
    }
  });
  const position = usePosition(close);

  const tracks = arcs(state.rows);
  const caption = (r: Limit) => {
    const track = tracks.find((t) => t.row === r);
    return tracks.length === 2 && track
      ? track.position + " · " + r.label
      : r.label;
  };
  const empty = failed
    ? "插件连接失败，请检查插件状态"
    : !state.connected
      ? "模型尚未就绪，请查看设置 → ChatGPT"
      : state.blocked
        ? "套餐或应用用量受限"
        : state.checked
          ? "暂无套餐余量数据"
          : "暂无额度数据";
  const detail = mode === "detail";
  const active = row === null ? undefined : state.rows[row];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        color: "var(--dsw-alias-label-primary,CanvasText)",
        position: "fixed",
        ...position.style,
        zIndex: 12,
        pointerEvents: "auto",
      }}
    >
      <button
        {...position.handlers}
        ref={ref}
        type="button"
        aria-label={
          "ChatGPT 用量" +
          tracks.map((t) => "，" + caption(t.row) + " " + value(t.row)).join("")
        }
        aria-expanded={detail}
        onPointerEnter={(e) => {
          if (!position.moving && !detail && e.pointerType !== "touch") {
            open("hover");
            void refresh();
          }
        }}
        onPointerLeave={() => {
          if (!detail) close();
        }}
        onClick={(e) => {
          if (e.detail !== 0 && position.moved.current) return;
          if (detail) close();
          else {
            open("detail");
            void refresh();
          }
        }}
        style={{
          ...button,
          width: 34,
          height: 34,
          touchAction: "none",
          userSelect: "none",
          boxShadow: "var(--dsw-elevation-panel,0 2px 9px #0002)",
          cursor: position.moving ? "grabbing" : "pointer",
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          background:
            "var(--dsw-alias-button-floating-fill,var(--dsw-alias-bg-layer-2,Canvas))",
        }}
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 28 28"
          aria-hidden="true"
          style={{ opacity: tracks.length ? 0.9 : 0.6 }}
        >
          {!tracks.length && (
            <circle
              cx="14"
              cy="14"
              r="11"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              pathLength="100"
              strokeDasharray="3 6"
              strokeLinecap="round"
            />
          )}
          {tracks.map((t) => (
            <g
              key={t.position}
              data-arc={t.position}
              fill="none"
              stroke={t.color}
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle
                cx="14"
                cy="14"
                r="11"
                pathLength="100"
                transform={"rotate(" + t.trackStart + " 14 14)"}
                strokeDasharray={t.span + " 100"}
                opacity={t.fill === 0 ? 0.48 : 0.16}
              />
              {t.fill > 0 && (
                <circle
                  cx="14"
                  cy="14"
                  r="11"
                  pathLength="100"
                  transform={"rotate(" + t.start + " 14 14)"}
                  strokeDasharray={t.fill + " 100"}
                />
              )}
            </g>
          ))}
          <rect
            x="10.5"
            y="10.5"
            width="7"
            height="7"
            rx="2"
            transform="rotate(45 14 14)"
            fill="currentColor"
            opacity=".55"
          />
        </svg>
      </button>
      {mode !== "closed" && (
        <div
          key={mode}
          ref={panel}
          popover="manual"
          role={detail ? "dialog" : "tooltip"}
          aria-label="ChatGPT 用量"
          style={{
            ...surface,
            width: detail ? "min(280px, calc(100vw - 16px))" : "max-content",
            maxWidth: "calc(100vw - 16px)",
            pointerEvents: detail ? "auto" : "none",
          }}
        >
          {detail && (
            <div
              style={{
                padding: "6px 9px 10px",
                opacity: 0.68,
                borderBottom: divider,
              }}
            >
              {state.source === "codex"
                ? "Codex 额度 · 与 DSH 上限可能不同"
                : "ChatGPT · 套餐用量"}
            </div>
          )}
          <div
            style={{ maxHeight: "55vh", overflowY: "auto" }}
            onScroll={() => focus(null)}
          >
            {detail && state.usage && state.usage.requests > 0 && (
              <div style={{ padding: "7px 9px", fontSize: 12, opacity: 0.84 }}>
                本次连接 · {state.usage.requests} 次请求
                <br />
                输入 {state.usage.input.toLocaleString()} · 输出{" "}
                {state.usage.output.toLocaleString()} Token
              </div>
            )}
            {state.rows.length === 0 && (
              <div style={{ padding: "8px 10px" }}>
                {empty}
                {!detail ? " · 点击查看" : ""}
              </div>
            )}
            {state.rows.map((r, i) =>
              detail ? (
                <div
                  tabIndex={0}
                  key={i}
                  data-limit={i}
                  onFocus={() => focus(i)}
                  onBlur={() => focus(null)}
                  onPointerEnter={() => focus(i)}
                  onPointerLeave={() => focus(null)}
                  onClick={() => focus(i)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 12,
                    borderRadius: 9,
                    padding: "8px 9px",
                    background: i === row ? highlight : "transparent",
                    cursor: "default",
                  }}
                >
                  <span>{caption(r)}</span>
                  <span>{value(r)}</span>
                </div>
              ) : (
                <div key={i} style={{ paddingInline: 9, textAlign: "right" }}>
                  {state.source === "codex" ? "Codex · " : ""}
                  {caption(r)} · {value(r)}
                </div>
              ),
            )}
          </div>
          {detail &&
            state.connected &&
            (auto || !state.rows.length || state.source === "codex") && (
              <div style={{ padding: "4px 9px 10px" }}>
                {state.notice && (
                  <div role="status" style={{ fontSize: 12 }}>
                    {state.notice}
                  </div>
                )}
                {state.source !== "codex" && (
                  <div style={{ fontSize: 12, opacity: 0.72, marginBottom: 5 }}>
                    可选 · 通过本机 Codex 核对邮箱并读取限额。与 DSH
                    上限可能不同。
                  </div>
                )}
                <button
                  type="button"
                  style={{ ...button, textDecoration: "underline" }}
                  onClick={() => void refresh(true)}
                >
                  {state.source === "codex"
                    ? "刷新 Codex 额度"
                    : "读取本机 Codex 额度"}
                </button>
                <label
                  style={{
                    display: "flex",
                    gap: 6,
                    alignItems: "center",
                    marginTop: 7,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => {
                      enabled.current = e.currentTarget.checked;
                      setAuto(enabled.current);
                      if (enabled.current) void refresh();
                    }}
                  />
                  自动刷新本机 Codex 额度（仅本次）
                </label>
              </div>
            )}
          {detail && (
            <div
              style={{
                borderTop: divider,
                padding: "10px 9px 6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <a
                href="https://chatgpt.com/settings/usage"
                target="_blank"
                rel="noreferrer"
                style={{ color: "inherit", textDecoration: "none" }}
              >
                管理用量 ↗
              </a>
              {position.custom ? (
                <button type="button" style={button} onClick={position.reset}>
                  恢复位置
                </button>
              ) : (
                <small style={{ opacity: 0.65 }}>
                  {state.checked
                    ? "上次响应 " + new Date(state.checked).toLocaleTimeString()
                    : "尚未获取余量"}
                </small>
              )}
            </div>
          )}
          {detail && active && (
            <span
              role="tooltip"
              ref={tip}
              style={{
                ...surface,
                padding: "5px 12px",
                whiteSpace: "nowrap",
                pointerEvents: "none",
                borderRadius: 20,
              }}
            >
              {countdown(active.reset, now)}
            </span>
          )}
        </div>
      )}
    </span>
  );
}

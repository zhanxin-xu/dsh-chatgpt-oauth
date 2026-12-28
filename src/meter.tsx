import * as React from "react";
import { countdown, summary, type Snapshot, type Limit } from "./quota.js";
import { usePosition } from "./position.js";
type Load = () => Promise<Snapshot>;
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
  const refresh = React.useCallback(async () => {
    const id = ++seq.current;
    try {
      const next = await load();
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
  }, [load]);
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
    if (el.showPopover && !el.matches(":popover-open")) el.showPopover();
    const a = anchor.getBoundingClientRect(),
      w = el.offsetWidth,
      h = el.offsetHeight;
    const left = Math.max(
      6,
      Math.min(
        innerWidth - w - (mode === "detail" && innerWidth > w + 225 ? 210 : 6),
        a.left + a.width / 2 - w / 2,
      ),
    );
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

  const low = summary(state),
    color =
      low === undefined
        ? "currentColor"
        : low <= 10
          ? "#e45858"
          : low <= 30
            ? "#ec972f"
            : "currentColor";
  const empty = failed
    ? "插件连接失败，请检查插件状态"
    : !state.connected
      ? "模型尚未就绪，请查看设置 → ChatGPT"
      : state.blocked
        ? "套餐或应用用量受限"
        : state.checked
          ? "未返回套餐余量"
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
          "ChatGPT 用量" + (low === undefined ? "" : "，最低剩余 " + low + "%")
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
          style={{ color, opacity: low === undefined ? 0.6 : 0.9 }}
        >
          <circle
            cx="14"
            cy="14"
            r="11"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            opacity=".16"
          />
          <circle
            cx="14"
            cy="14"
            r="11"
            pathLength="100"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            transform="rotate(-90 14 14)"
            strokeDasharray={low === undefined ? "3 6" : low + " 100"}
            opacity={low === 0 ? 0 : 1}
          />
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
              用量来源：ChatGPT 套餐
            </div>
          )}
          <div
            style={{ maxHeight: "55vh", overflowY: "auto" }}
            onScroll={() => focus(null)}
          >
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
                  <span>{r.label}</span>
                  <span>{value(r)}</span>
                </div>
              ) : (
                <div key={i} style={{ paddingInline: 9, textAlign: "right" }}>
                  {r.label} · {value(r)}
                </div>
              ),
            )}
          </div>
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
                    ? "更新于 " + new Date(state.checked).toLocaleTimeString()
                    : "等待服务器数据"}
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

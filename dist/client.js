window.__ModuleLoader__.load({id:"dsh-chatgpt-oauth",factory:(require)=>{var module={exports:{}};var exports=module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);

// src/arcs.ts
function period(row2) {
  return row2.minutes ?? {
    "5 \u5C0F\u65F6\u7528\u91CF\u4E0A\u9650": 300,
    \u6BCF\u65E5\u9650\u989D: 1440,
    \u6BCF\u5468\u9650\u989D: 10080,
    \u6BCF\u6708\u9650\u989D: 43200
  }[row2.label] ?? Infinity;
}
var center = 16;
var radius = 12.5;
function track(from, sweep) {
  const point = (deg) => {
    const rad = deg * Math.PI / 180;
    return [Math.cos(rad), Math.sin(rad)].map((v) => (center + radius * v).toFixed(4)).join(" ");
  };
  const arc = (to) => `A${radius} ${radius} 0 0 ${sweep > 0 ? 1 : 0} ${point(to)}`;
  return `M${point(from)} ${arc(from + sweep / 2)} ${arc(from + sweep)}`;
}
var upper = track(-140, 100);
var lower = track(-170, -200);
var full = track(-90, 360);
function arcs(rows) {
  const windows = rows.filter(
    (r) => r.remaining !== void 0 && Number.isFinite(r.remaining) && r.remaining >= 0 && r.remaining <= 100 && r.label !== "\u5DE5\u4F5C\u7A7A\u95F4\u989D\u5EA6" && r.label !== "\u989D\u5916\u989D\u5EA6"
  ).sort((a, b) => period(a) - period(b)).slice(0, 2);
  const split = windows.length === 2;
  return windows.map((row2, i) => ({
    row: row2,
    path: split ? i === 0 ? upper : lower : full,
    remaining: row2.remaining,
    low: row2.remaining < 15,
    position: split ? i === 0 ? "\u4E0A\u5F27" : "\u4E0B\u5F27" : "\u5355\u73AF"
  }));
}

// src/meter.tsx
var React2 = __toESM(require("react"), 1);

// src/quota.ts
function countdown(reset, now) {
  if (reset === void 0) return "\u672A\u63D0\u4F9B\u91CD\u7F6E\u65F6\u95F4";
  const mins = Math.ceil((reset - now) / 6e4);
  if (mins <= 0) return "\u7B49\u5F85\u66F4\u65B0";
  const days = Math.floor(mins / 1440), hours = Math.floor(mins % 1440 / 60);
  return [
    days && days + " \u5929",
    hours && hours + " \u5C0F\u65F6",
    mins % 60 && mins % 60 + " \u5206\u949F"
  ].filter(Boolean).join(" ") + "\u540E\u91CD\u7F6E";
}

// src/position.ts
var React = __toESM(require("react"), 1);
var key = "dsh-chatgpt.usage-position.v1";
var clamp = (v) => Math.max(0, Math.min(1, v));
function read() {
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y))
      return { x: clamp(p.x), y: clamp(p.y) };
  } catch {
  }
  return null;
}
function coordinates(p, w, h, anchor) {
  const width = Math.max(0, w - 66), height = Math.max(0, h - 100);
  const x = p ? 16 + width * p.x : (anchor?.x ?? w - 50) - 42;
  const y = p ? 50 + height * p.y : anchor?.y ?? h - 50;
  return {
    left: Math.round(Math.max(0, Math.min(w - 42, Math.max(8, x)))),
    top: Math.round(Math.max(0, Math.min(h - 42, Math.max(42, y))))
  };
}
function usePosition(close) {
  const [pos, set] = React.useState(read);
  const [anchor, sync] = React.useState();
  const [size, resize] = React.useState(() => [innerWidth, innerHeight]);
  const drag = React.useRef(null);
  const moved = React.useRef(false);
  const [moving, move] = React.useState(false);
  React.useEffect(() => {
    const onResize = () => resize([innerWidth, innerHeight]);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  React.useLayoutEffect(() => {
    if (pos) return;
    function follow() {
      const target = document.querySelector(
        '[data-slot-item="experimental-inspector.launcher"] button,button[aria-label*="Host CPU"],button[aria-label*="CPU \u91C7\u6837"]'
      );
      const rect = target?.getBoundingClientRect();
      const next = rect?.width && rect.width < 60 ? { x: rect.left, y: rect.top } : void 0;
      sync((old) => old?.x === next?.x && old?.y === next?.y ? old : next);
    }
    follow();
    const t = setInterval(follow, 900);
    return () => clearInterval(t);
  }, [pos]);
  function save(p) {
    set(p);
    try {
      if (p) localStorage.setItem(key, JSON.stringify(p));
      else localStorage.removeItem(key);
    } catch {
    }
  }
  function finish(e) {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    if (drag.current.next) save(drag.current.next);
    drag.current = null;
    move(false);
  }
  const handlers = {
    onPointerDown(e) {
      if (e.button !== 0 || !e.isPrimary) return;
      const r = e.currentTarget.getBoundingClientRect();
      moved.current = false;
      drag.current = {
        id: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        offset: { x: e.clientX - r.left, y: e.clientY - r.top }
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        drag.current = null;
      }
    },
    onPointerMove(e) {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      if (!d.next && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) < (e.pointerType === "touch" ? 9 : 4))
        return;
      if (!d.next) {
        close();
        move(true);
        moved.current = true;
      }
      d.next = {
        x: clamp((e.clientX - d.offset.x - 16) / Math.max(1, innerWidth - 66)),
        y: clamp(
          (e.clientY - d.offset.y - 50) / Math.max(1, innerHeight - 100)
        )
      };
      set(d.next);
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish
  };
  return {
    handlers,
    moved,
    moving,
    style: coordinates(pos, size[0], size[1], anchor),
    reset: () => {
      save(null);
      close();
    },
    custom: !!pos
  };
}

// src/meter.tsx
var round = { cornerShape: "round" };
var surface = {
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
  zIndex: 1e4,
  boxSizing: "border-box"
};
var button = {
  font: "inherit",
  color: "inherit",
  background: "transparent",
  border: 0,
  cursor: "pointer",
  padding: 0
};
var highlight = "color-mix(in srgb,currentColor 8%,transparent)";
var divider = "1px solid color-mix(in srgb,currentColor 11%,transparent)";
var value = (r) => r.remaining !== void 0 ? "\u5269\u4F59 " + (r.remaining > 0 && r.remaining < 1 ? "<1" : Number(r.remaining.toFixed(1))) + "%" : "\u989D\u5EA6\uFF1A" + r.balance;
function panelLeft(x, w, viewport) {
  return Math.max(6, Math.min(viewport - w - 6, x - w / 2));
}
var MeterBoundary = class extends React2.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
};
function ProtectedRing(props) {
  return /* @__PURE__ */ React2.createElement(MeterBoundary, null, /* @__PURE__ */ React2.createElement(Ring, { ...props }));
}
function Ring({ load }) {
  const [state, set] = React2.useState({ rows: [] }), [now, clock] = React2.useState(Date.now);
  const [mode, open] = React2.useState("closed");
  const [row2, focus] = React2.useState(null);
  const [failed, fail] = React2.useState(false);
  const ref = React2.useRef(null), panel = React2.useRef(null), tip = React2.useRef(null);
  const seq = React2.useRef(0);
  const refresh = React2.useCallback(async () => {
    const id = ++seq.current;
    try {
      const next = await load();
      if (seq.current !== id) return;
      set(next);
      fail(false);
      clock(Date.now());
    } catch {
      if (seq.current !== id) return;
      fail(true);
      set({ rows: [] });
    }
  }, [load]);
  React2.useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 5e3);
    return () => {
      seq.current++;
      clearInterval(timer);
    };
  }, [refresh]);
  function close() {
    focus(null);
    open("closed");
  }
  React2.useEffect(() => {
    if (mode === "closed") return;
    const outside = (e) => {
      if (!ref.current?.contains(e.target) && !panel.current?.contains(e.target))
        close();
    };
    const key2 = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", key2, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", key2, true);
      window.removeEventListener("resize", close);
    };
  }, [mode]);
  React2.useLayoutEffect(() => {
    const el = panel.current, anchor = ref.current;
    if (!el || !anchor) return;
    if (el.showPopover && el.isConnected && !el.matches(":popover-open")) {
      try {
        el.showPopover();
      } catch {
        close();
        return;
      }
    }
    const a = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const left = panelLeft(a.left + a.width / 2, w, innerWidth);
    const top = Math.max(
      6,
      a.top > h + 12 ? a.top - h - 8 : Math.min(innerHeight - h - 6, a.bottom + 8)
    );
    el.style.left = left + "px";
    el.style.top = top + "px";
    const tt = tip.current;
    if (tt && row2 !== null) {
      const box = el.querySelector('[data-limit="' + row2 + '"]')?.getBoundingClientRect();
      if (!box) return;
      const right = left + w + 10, other = left - tt.offsetWidth - 10;
      const x = right + tt.offsetWidth <= innerWidth - 6 ? right : other >= 6 ? other : Math.min(innerWidth - tt.offsetWidth - 6, left);
      const y = x === right || x === other ? box.top + (box.height - tt.offsetHeight) / 2 : top - tt.offsetHeight - 5;
      tt.style.left = Math.max(6, x) + "px";
      tt.style.top = Math.max(5, y) + "px";
    }
  });
  const position = usePosition(close);
  const tracks = arcs(state.rows);
  const empty = failed ? "\u63D2\u4EF6\u8FDE\u63A5\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u63D2\u4EF6\u72B6\u6001" : !state.connected ? "\u6A21\u578B\u5C1A\u672A\u5C31\u7EEA\uFF0C\u8BF7\u67E5\u770B\u8BBE\u7F6E \u2192 ChatGPT" : state.blocked ? "\u5957\u9910\u6216\u5E94\u7528\u7528\u91CF\u53D7\u9650" : state.checked ? "\u6682\u65E0\u5957\u9910\u4F59\u91CF\u6570\u636E" : "\u6682\u65E0\u989D\u5EA6\u6570\u636E";
  const detail = mode === "detail";
  const active = row2 === null ? void 0 : state.rows[row2];
  return /* @__PURE__ */ React2.createElement(
    "span",
    {
      style: {
        display: "inline-flex",
        alignItems: "center",
        color: "var(--dsw-alias-label-primary,CanvasText)",
        position: "fixed",
        ...position.style,
        zIndex: 12,
        pointerEvents: "auto"
      }
    },
    /* @__PURE__ */ React2.createElement(
      "button",
      {
        ...position.handlers,
        ref,
        type: "button",
        "aria-label": "ChatGPT \u7528\u91CF" + tracks.map((t) => "\uFF0C" + t.row.label + " " + value(t.row)).join(""),
        "aria-expanded": detail,
        onPointerEnter: (e) => {
          if (!position.moving && !detail && e.pointerType !== "touch") {
            open("hover");
            void refresh();
          }
        },
        onPointerLeave: () => {
          if (!detail) close();
        },
        onClick: (e) => {
          if (e.detail !== 0 && position.moved.current) return;
          if (detail) close();
          else {
            open("detail");
            void refresh();
          }
        },
        style: {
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
          ...round,
          background: "var(--dsw-alias-button-floating-fill,var(--dsw-alias-bg-layer-2,Canvas))"
        }
      },
      /* @__PURE__ */ React2.createElement(
        "svg",
        {
          width: "24",
          height: "24",
          viewBox: "2.5 2.5 27 27",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "2",
          strokeLinecap: "round",
          "aria-hidden": "true"
        },
        !tracks.length && /* @__PURE__ */ React2.createElement(
          "circle",
          {
            cx: center,
            cy: center,
            r: radius,
            pathLength: "100",
            strokeDasharray: "3 6",
            opacity: ".5"
          }
        ),
        tracks.map((t) => /* @__PURE__ */ React2.createElement("g", { key: t.position, "data-arc": t.position }, /* @__PURE__ */ React2.createElement("path", { d: t.path, opacity: ".14" }), /* @__PURE__ */ React2.createElement(
          "path",
          {
            d: t.path,
            pathLength: "100",
            strokeDasharray: "100",
            strokeDashoffset: 100 - t.remaining,
            stroke: t.low ? "#e45858" : "currentColor",
            opacity: t.remaining === 0 ? 0 : t.low ? 1 : 0.62,
            style: { transition: "stroke-dashoffset .3s" }
          }
        ))),
        /* @__PURE__ */ React2.createElement(
          "rect",
          {
            x: center - 4,
            y: center - 4,
            width: "8",
            height: "8",
            rx: "2",
            transform: `rotate(45 ${center} ${center})`,
            fill: "currentColor",
            stroke: "none",
            opacity: ".22"
          }
        )
      )
    ),
    mode !== "closed" && /* @__PURE__ */ React2.createElement(
      "div",
      {
        key: mode,
        ref: panel,
        popover: "manual",
        role: detail ? "dialog" : "tooltip",
        "aria-label": "ChatGPT \u7528\u91CF",
        style: {
          ...surface,
          width: detail ? "min(280px, calc(100vw - 16px))" : "max-content",
          maxWidth: "calc(100vw - 16px)",
          pointerEvents: detail ? "auto" : "none"
        }
      },
      detail && /* @__PURE__ */ React2.createElement(
        "div",
        {
          style: {
            padding: "6px 9px 10px",
            opacity: 0.68,
            borderBottom: divider
          }
        },
        state.source === "codex" ? "Codex \u989D\u5EA6" : "ChatGPT \xB7 \u5957\u9910\u7528\u91CF"
      ),
      /* @__PURE__ */ React2.createElement(
        "div",
        {
          style: { maxHeight: "55vh", overflowY: "auto" },
          onScroll: () => focus(null)
        },
        state.rows.length === 0 && /* @__PURE__ */ React2.createElement("div", { style: { padding: "8px 10px" } }, state.notice || empty, !detail ? " \xB7 \u70B9\u51FB\u67E5\u770B" : ""),
        state.rows.map(
          (r, i) => detail ? /* @__PURE__ */ React2.createElement(
            "div",
            {
              tabIndex: 0,
              key: i,
              "data-limit": i,
              onFocus: () => focus(i),
              onBlur: () => focus(null),
              onPointerEnter: () => focus(i),
              onPointerLeave: () => focus(null),
              onClick: () => focus(i),
              style: {
                display: "flex",
                justifyContent: "space-between",
                gap: 12,
                borderRadius: 9,
                padding: "8px 9px",
                background: i === row2 ? highlight : "transparent",
                cursor: "default"
              }
            },
            /* @__PURE__ */ React2.createElement("span", null, r.label),
            /* @__PURE__ */ React2.createElement("span", null, value(r))
          ) : /* @__PURE__ */ React2.createElement("div", { key: i, style: { paddingInline: 9, textAlign: "right" } }, state.source === "codex" ? "Codex \xB7 " : "", r.label, " \xB7 ", value(r))
        )
      ),
      detail && /* @__PURE__ */ React2.createElement(
        "div",
        {
          style: {
            borderTop: divider,
            padding: "10px 9px 6px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between"
          }
        },
        /* @__PURE__ */ React2.createElement(
          "a",
          {
            href: "https://chatgpt.com/settings/usage",
            target: "_blank",
            rel: "noreferrer",
            style: { color: "inherit", textDecoration: "none" }
          },
          "\u7BA1\u7406\u7528\u91CF \u2197"
        ),
        position.custom ? /* @__PURE__ */ React2.createElement("button", { type: "button", style: button, onClick: position.reset }, "\u6062\u590D\u4F4D\u7F6E") : /* @__PURE__ */ React2.createElement("small", { style: { opacity: 0.65 } }, state.checked ? "\u66F4\u65B0\u4E8E " + new Date(state.checked).toLocaleTimeString() : "\u5C1A\u672A\u83B7\u53D6\u4F59\u91CF")
      ),
      detail && active && /* @__PURE__ */ React2.createElement(
        "span",
        {
          role: "tooltip",
          ref: tip,
          style: {
            ...surface,
            padding: "5px 12px",
            whiteSpace: "nowrap",
            pointerEvents: "none",
            borderRadius: 20,
            ...round
          }
        },
        countdown(active.reset, now)
      )
    )
  );
}

// src/fast.tsx
var React3 = __toESM(require("react"), 1);

// src/route.ts
var route = "dsh-chatgpt";

// src/fast.tsx
var style = `
.dsh-chatgpt-fast{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:none;color:inherit;opacity:.55;cursor:pointer;transition:background .15s,opacity .15s}
.dsh-chatgpt-fast:hover{opacity:1;background:color-mix(in srgb,currentColor 8%,transparent)}
.dsh-chatgpt-fast[aria-pressed=true]{opacity:1;color:#d9952b}
.dsh-chatgpt-fast:focus-visible{outline:2px solid currentColor;outline-offset:1px}
`;
function FastButton({
  directory,
  call
}) {
  const { current, groups } = React3.useSyncExternalStore(
    React3.useCallback((fn) => directory.subscribe(fn), [directory]),
    () => directory.getSnapshot()
  );
  const [state, set] = React3.useState({});
  const [busy, wait] = React3.useState(false);
  const [failed, fail] = React3.useState("");
  const mine = current?.provider === route;
  React3.useEffect(() => {
    if (!mine) return;
    let gone = false;
    call("status").then(
      (next) => !gone && set(next),
      () => {
      }
    );
    return () => {
      gone = true;
    };
  }, [mine, current?.model, groups]);
  if (!mine || typeof state.fast !== "boolean" || !state.models?.some((m) => m.slug === current.model && m.fast))
    return null;
  async function toggle() {
    if (busy) return;
    wait(true);
    try {
      const next = await call("fast", { enabled: !state.fast });
      set(next);
      fail(next.error ?? "");
    } catch {
      fail("\u64CD\u4F5C\u6CA1\u6709\u6210\u529F\uFF0C\u8BF7\u91CD\u8BD5\u3002");
    } finally {
      wait(false);
    }
  }
  return /* @__PURE__ */ React3.createElement(React3.Fragment, null, /* @__PURE__ */ React3.createElement("style", null, style), /* @__PURE__ */ React3.createElement(
    "button",
    {
      type: "button",
      className: "dsh-chatgpt-fast",
      "aria-label": "Fast \u6A21\u5F0F",
      "aria-pressed": state.fast,
      title: failed || (state.fast ? "Fast \u6A21\u5F0F\u5DF2\u5F00\u542F\uFF1A\u56DE\u590D\u66F4\u5FEB\uFF0C\u66F4\u8017\u5957\u9910\u989D\u5EA6" : "\u5F00\u542F Fast \u6A21\u5F0F\uFF1A\u56DE\u590D\u66F4\u5FEB\uFF0C\u66F4\u8017\u5957\u9910\u989D\u5EA6"),
      onMouseDown: (e) => e.preventDefault(),
      onClick: () => void toggle()
    },
    /* @__PURE__ */ React3.createElement(
      "svg",
      {
        "aria-hidden": true,
        width: "16",
        height: "16",
        viewBox: "0 0 16 16",
        fill: state.fast ? "currentColor" : "none",
        stroke: "currentColor",
        strokeWidth: "1.3",
        strokeLinejoin: "round"
      },
      /* @__PURE__ */ React3.createElement("path", { d: "M9 1.8 3.2 9h4l-.7 5.2L12.8 7H8.6L9 1.8Z" })
    )
  ));
}

// src/client.tsx
var React4 = __toESM(require("react"), 1);
var inject = ["slots", "connection"];
var border = "1px solid color-mix(in srgb,currentColor 14%,transparent)";
var row = {
  display: "flex",
  alignItems: "center",
  flexWrap: "wrap",
  gap: 10
};
var styles = `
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
function apply(ctx) {
  const rpc = ctx.connection.rpc;
  let channel;
  const send = (kind, op, payload = {}) => kind === "shared" ? rpc.call("/api", "dsh-chatgpt/" + op, payload) : rpc.call("/dsh-chatgpt", op, payload);
  async function call(op, payload = {}) {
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
    if (!r.ok || !Array.isArray(r.value?.rows))
      throw Error("quota unavailable");
    return r.value;
  };
  function mountRing() {
    return ctx.slots.inject(
      "shell.overlay",
      () => ctx.slots.register(
        {
          name: "shell.overlay",
          id: "dsh-chatgpt-usage",
          inject: () => ({ load })
        },
        ProtectedRing
      )
    );
  }
  function mountFast() {
    ctx.inject?.(["slots", "modelDirectories"], (scope) => {
      scope.slots.inject(
        "conversation.input.right",
        () => scope.slots.register(
          {
            name: "conversation.input.right",
            id: "dsh-chatgpt-fast",
            order: 100,
            inject: (session) => ({
              directory: scope.modelDirectories.directoryFor(session).store,
              call: async (op, payload) => {
                const r = await call(op, payload);
                if (!r.ok) throw Error("rejected");
                return r.value;
              }
            })
          },
          FastButton
        )
      );
    });
  }
  function Page() {
    const [s, set] = React4.useState({ busy: "init", models: [] });
    const [consent, agree] = React4.useState(false);
    const [waiting, wait] = React4.useState(false);
    const serial = React4.useRef(0);
    async function run(op, payload = {}) {
      const id = ++serial.current;
      wait(true);
      try {
        const result = await call(op, payload);
        if (id === serial.current)
          set(
            result.ok ? result.value : {
              models: [],
              error: "\u4EC5\u5141\u8BB8\u672C\u673A\u4E2A\u4EBA\u73AF\u5883\u3002\u8BF7\u68C0\u67E5 DSH \u8FDE\u63A5\u6743\u9650\u3002"
            }
          );
      } catch {
        if (id === serial.current)
          set(
            s.status ? {
              ...s,
              busy: "",
              error: "\u64CD\u4F5C\u6CA1\u6709\u6210\u529F\u3002\u5982\u679C\u521A\u66F4\u65B0\u8FC7\u63D2\u4EF6\uFF0C\u8BF7\u5B8C\u5168\u9000\u51FA\u5E76\u91CD\u65B0\u6253\u5F00 DSH\u3002"
            } : { models: [], error: "\u8FDE\u63A5\u5931\u8D25\uFF0C\u8BF7\u786E\u8BA4\u63D2\u4EF6\u5DF2\u5728\u672C\u673A\u542F\u7528\u3002" }
          );
      } finally {
        if (id === serial.current) wait(false);
      }
    }
    React4.useEffect(() => {
      void run("status");
      return () => {
        serial.current++;
      };
    }, []);
    React4.useEffect(() => {
      if (!s.busy || waiting) return;
      const timer = setTimeout(() => void run("status"), 900);
      return () => clearTimeout(timer);
    }, [s, waiting]);
    const button2 = (op, label, primary = false, disabled = false) => /* @__PURE__ */ React4.createElement(
      "button",
      {
        type: "button",
        disabled: waiting || disabled,
        onClick: () => void run(op),
        style: {
          border,
          borderRadius: 9,
          font: "inherit",
          fontWeight: 500,
          padding: "9px 15px",
          background: primary ? "#12634f" : "transparent",
          color: primary ? "white" : "inherit",
          cursor: "pointer",
          opacity: waiting || disabled ? 0.55 : 1
        }
      },
      label
    );
    const quiet = (op, label) => /* @__PURE__ */ React4.createElement(
      "button",
      {
        type: "button",
        className: "dsh-chatgpt-quiet",
        disabled: waiting || !!s.busy,
        onClick: () => void run(op)
      },
      label
    );
    const [open, setOpen] = React4.useState(false);
    const dialog = React4.useRef(null);
    React4.useEffect(() => {
      if (s.sharing && !s.busy && dialog.current && !dialog.current.open) {
        try {
          if (localStorage.getItem("dsh-chatgpt.welcome")) return;
        } catch {
        }
        dialog.current.showModal();
      }
    }, [s.sharing, s.busy]);
    const login = s.busy === "login" || s.busy === "switch";
    const connected = s.status === "connected" && s.sharing;
    const hidden = new Set(s.hidden);
    const selected = s.models.filter((m) => !hidden.has(m.slug)).length;
    const all = selected > 0 && selected === s.models.length;
    function select(slugs, show) {
      if (waiting) return;
      for (const slug of slugs)
        if (show) hidden.delete(slug);
        else hidden.add(slug);
      const next = [...hidden];
      set({ ...s, hidden: next });
      void run("models", { hidden: next });
    }
    return /* @__PURE__ */ React4.createElement(
      "section",
      {
        style: {
          maxWidth: 670,
          margin: "8px auto",
          fontSize: 14,
          lineHeight: 1.6,
          color: "var(--dsw-alias-label-primary,inherit)"
        }
      },
      /* @__PURE__ */ React4.createElement(
        "dialog",
        {
          ref: dialog,
          style: {
            background: "var(--dsw-alias-bg-layer-2,Canvas)",
            color: "inherit",
            border,
            borderRadius: 16,
            padding: 24,
            maxWidth: 360
          },
          onClose: () => {
            try {
              localStorage.setItem("dsh-chatgpt.welcome", "yes");
            } catch {
            }
          }
        },
        /* @__PURE__ */ React4.createElement("strong", null, "\u5DF2\u542F\u7528 ChatGPT \u5957\u9910"),
        /* @__PURE__ */ React4.createElement("p", null, "\u4F7F\u7528\u6B64\u63D0\u4F9B\u65B9\u65F6\uFF0C\u7B26\u5408\u6761\u4EF6\u7684\u8BF7\u6C42\u4F1A\u6D88\u8017\u4F60\u7684\u5957\u9910\u989D\u5EA6\u3002\u53EF\u5728 ChatGPT \u8BBE\u7F6E\u4E2D\u7BA1\u7406\u7528\u91CF\u3002"),
        /* @__PURE__ */ React4.createElement("form", { method: "dialog" }, /* @__PURE__ */ React4.createElement(
          "button",
          {
            style: {
              padding: "8px 16px",
              borderRadius: 9,
              background: "#12634f",
              color: "white",
              border
            }
          },
          "\u77E5\u9053\u4E86"
        ))
      ),
      /* @__PURE__ */ React4.createElement("h2", { style: { fontSize: 19, marginBottom: 4 } }, "ChatGPT"),
      /* @__PURE__ */ React4.createElement("p", { style: { marginTop: 0, opacity: 0.76 } }, "\u5728 DSH \u4E2D\u4F7F\u7528\u4F60\u7684 ChatGPT \u5957\u9910\uFF0C\u989D\u5EA6\u4E0E\u8D26\u53F7\u5171\u4EAB\u3002"),
      /* @__PURE__ */ React4.createElement("style", null, styles),
      /* @__PURE__ */ React4.createElement(
        "div",
        {
          style: {
            border,
            borderRadius: 15,
            padding: "14px 20px",
            marginBlock: 20
          }
        },
        /* @__PURE__ */ React4.createElement("div", { style: { ...row, justifyContent: "space-between" } }, /* @__PURE__ */ React4.createElement("div", { style: { minWidth: 0 } }, /* @__PURE__ */ React4.createElement("strong", { style: { overflowWrap: "anywhere" } }, s.email || "\u4E2A\u4EBA\u8D26\u53F7"), /* @__PURE__ */ React4.createElement(
          "small",
          {
            role: "status",
            style: { display: "flex", alignItems: "center", gap: 6 }
          },
          /* @__PURE__ */ React4.createElement(
            "span",
            {
              "aria-hidden": true,
              className: "dsh-chatgpt-dot",
              "data-on": connected && !s.busy || void 0
            }
          ),
          /* @__PURE__ */ React4.createElement("span", { style: { opacity: 0.7 } }, login ? "\u7B49\u5F85\u6D4F\u89C8\u5668\u6388\u6743\u2026" : s.busy ? "\u6B63\u5728\u540C\u6B65\u2026" : connected ? "\u5DF2\u8FDE\u63A5" : s.status === "connected" ? "\u5C1A\u672A\u6388\u6743\u989D\u5EA6" : "\u672A\u8FDE\u63A5")
        )), connected && !login && quiet("logout", "\u9000\u51FA\u767B\u5F55")),
        s.error && /* @__PURE__ */ React4.createElement(
          "p",
          {
            role: "alert",
            style: { color: "var(--dsw-alias-state-error-primary,#c65a34)" }
          },
          s.error
        ),
        login ? /* @__PURE__ */ React4.createElement(React4.Fragment, null, /* @__PURE__ */ React4.createElement("p", null, "\u8BF7\u5728\u7CFB\u7EDF\u6D4F\u89C8\u5668\u4E2D\u5B8C\u6210\u6388\u6743\uFF0C\u5B8C\u6210\u540E\u81EA\u52A8\u8FD4\u56DE\u3002\u672A\u6253\u5F00\u65F6\u8BF7\u53D6\u6D88\u5E76\u91CD\u8BD5\u3002"), button2("cancel", "\u53D6\u6D88\u767B\u5F55")) : s.busy || connected ? null : /* @__PURE__ */ React4.createElement(React4.Fragment, null, /* @__PURE__ */ React4.createElement("p", null, "\u901A\u8FC7 OpenAI \u5B98\u65B9\u9875\u9762\u6388\u6743\uFF0C\u65E0\u9700 API Key\u3002\u6240\u9009\u5BF9\u8BDD\u3001\u5DE5\u5177\u8BF4\u660E\u53CA\u6267\u884C\u7ED3\u679C\u4F1A\u53D1\u9001\u7ED9 OpenAI\u3002"), /* @__PURE__ */ React4.createElement("label", { style: { display: "block", marginBottom: 16 } }, /* @__PURE__ */ React4.createElement(
          "input",
          {
            type: "checkbox",
            checked: consent,
            onChange: (e) => agree(e.target.checked)
          }
        ), " ", "\u4EC5\u672C\u4EBA\u4F7F\u7528\u672C\u673A DSH\u3002\u6211\u5141\u8BB8\u672C\u4EBA\u53D1\u8D77\u7684\u4EFB\u52A1\u53CA\u5176\u81EA\u52A8\u6B65\u9AA4\uFF08\u542B\u6807\u9898\u3001\u4E0A\u4E0B\u6587\u538B\u7F29\uFF09\u4F7F\u7528\u5957\u9910\u989D\u5EA6\u3002"), /* @__PURE__ */ React4.createElement("div", { style: row }, button2("login", "\u4F7F\u7528 ChatGPT \u7EE7\u7EED", true, !consent), s.status !== "connected" && s.email && button2("switch", "\u4F7F\u7528\u5176\u4ED6\u8D26\u53F7", false, !consent), s.status === "connected" && button2("logout", "\u9000\u51FA\u767B\u5F55")))
      ),
      connected && typeof s.search === "boolean" && /* @__PURE__ */ React4.createElement(
        "label",
        {
          style: {
            ...row,
            flexWrap: "nowrap",
            alignItems: "flex-start",
            cursor: "pointer",
            border,
            borderRadius: 15,
            padding: "14px 20px",
            marginBlock: 20
          }
        },
        /* @__PURE__ */ React4.createElement("span", { style: { flex: 1 } }, /* @__PURE__ */ React4.createElement("strong", null, "\u4F7F\u7528 ChatGPT \u8BA2\u9605\u6A21\u578B\u65F6\uFF0C\u7528 GPT \u641C\u7D22"), /* @__PURE__ */ React4.createElement("small", { style: { display: "block", opacity: 0.7 } }, "\u5F00\u542F\u540E\u4F1A\u8986\u76D6 DSH \u4E2D\u8BBE\u7F6E\u7684\u5176\u4ED6\u641C\u7D22\uFF0C\u5E76\u6D88\u8017\u5957\u9910\u989D\u5EA6\u3002\u6362\u6210\u5176\u4ED6\u6A21\u578B\uFF08\u5305\u62EC\u7528 API Key \u914D\u7F6E\u7684 OpenAI \u6A21\u578B\uFF09\u65F6\uFF0C\u81EA\u52A8\u6062\u590D\u539F\u6765\u7684\u641C\u7D22\u3002")),
        /* @__PURE__ */ React4.createElement(
          "input",
          {
            type: "checkbox",
            role: "switch",
            checked: s.search,
            className: "dsh-chatgpt-switch",
            onChange: (e) => {
              if (waiting) return;
              const enabled = e.currentTarget.checked;
              set({ ...s, search: enabled });
              void run("search", { enabled });
            }
          }
        )
      ),
      connected && /* @__PURE__ */ React4.createElement(React4.Fragment, null, /* @__PURE__ */ React4.createElement("div", { style: { ...row, borderBottom: border, paddingBlock: 8 } }, /* @__PURE__ */ React4.createElement(
        "button",
        {
          type: "button",
          className: "dsh-chatgpt-fold",
          "aria-expanded": open,
          onClick: () => setOpen(!open)
        },
        /* @__PURE__ */ React4.createElement(
          "svg",
          {
            "aria-hidden": true,
            width: "12",
            height: "12",
            viewBox: "0 0 12 12",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: "1.5",
            strokeLinecap: "round",
            strokeLinejoin: "round"
          },
          /* @__PURE__ */ React4.createElement("path", { d: "M4 2l4 4-4 4" })
        ),
        /* @__PURE__ */ React4.createElement("strong", null, "\u6A21\u578B"),
        /* @__PURE__ */ React4.createElement("small", { style: { opacity: 0.68 } }, "\u5DF2\u9009 ", selected, " / ", s.models.length)
      ), quiet("refresh", "\u5237\u65B0\u6A21\u578B")), !open && /* @__PURE__ */ React4.createElement("div", { style: { ...row, gap: 8, paddingBlock: 12 } }, s.models.filter((m) => !hidden.has(m.slug)).map((m) => /* @__PURE__ */ React4.createElement("span", { key: m.slug, className: "dsh-chatgpt-chip" }, m.displayName)), !selected && /* @__PURE__ */ React4.createElement("small", { style: { opacity: 0.68 } }, "\u6CA1\u6709\u9009\u4E2D\u7684\u6A21\u578B\uFF0C\u5C55\u5F00\u540E\u53EF\u52FE\u9009\u3002")), open && s.models.length > 0 && /* @__PURE__ */ React4.createElement(React4.Fragment, null, /* @__PURE__ */ React4.createElement(
        "label",
        {
          style: {
            ...row,
            cursor: "pointer",
            borderBottom: border,
            paddingBlock: 12
          }
        },
        /* @__PURE__ */ React4.createElement(
          "input",
          {
            type: "checkbox",
            checked: all,
            ref: (el) => {
              if (el) el.indeterminate = selected > 0 && !all;
            },
            onChange: () => select(
              s.models.map((m) => m.slug),
              !all
            )
          }
        ),
        /* @__PURE__ */ React4.createElement("strong", null, "\u5168\u9009")
      ), s.models.map((m) => /* @__PURE__ */ React4.createElement(
        "label",
        {
          key: m.slug,
          style: {
            ...row,
            cursor: "pointer",
            borderBottom: border,
            paddingBlock: 12,
            overflowWrap: "anywhere"
          }
        },
        /* @__PURE__ */ React4.createElement(
          "input",
          {
            type: "checkbox",
            checked: !hidden.has(m.slug),
            onChange: (e) => select([m.slug], e.currentTarget.checked)
          }
        ),
        /* @__PURE__ */ React4.createElement("span", { style: { flex: 1 } }, m.displayName),
        /* @__PURE__ */ React4.createElement("small", { style: { opacity: 0.68 } }, m.slug)
      )), /* @__PURE__ */ React4.createElement("p", { style: { fontSize: 12, opacity: 0.7 } }, "\u52FE\u9009\u7684\u6A21\u578B\u4F1A\u51FA\u73B0\u5728\u8F93\u5165\u6846\u6A21\u578B\u9009\u62E9\u5668\u7684\u300CChatGPT \xB7 \u8BA2\u9605\u300D\u4E0B\u3002\u8D26\u53F7\u65B0\u589E\u7684\u6A21\u578B\u9ED8\u8BA4\u52FE\u9009\u3002"))),
      /* @__PURE__ */ React4.createElement("p", null, /* @__PURE__ */ React4.createElement(
        "a",
        {
          style: { color: "inherit" },
          href: "https://chatgpt.com/settings/usage",
          target: "_blank",
          rel: "noreferrer"
        },
        "\u7BA1\u7406 ChatGPT \u7528\u91CF \u2197"
      )),
      /* @__PURE__ */ React4.createElement("small", { style: { opacity: 0.7 } }, "\u4EC5\u7528\u4E8E\u4E2A\u4EBA\u672C\u5730\u4F1A\u8BDD\u3002\u8BF7\u52FF\u8FDE\u63A5\u5171\u4EAB\u673A\u5668\u4EBA\u3002\u9000\u51FA\u540E\u4FDD\u7559\u6CE8\u518C\u4FE1\u606F\uFF0C\u65B9\u4FBF\u518D\u6B21\u767B\u5F55\u3002")
    );
  }
  ctx.slots.inject(
    "settings.section",
    () => ctx.slots.register(
      {
        name: "settings.section",
        id: "dsh-chatgpt",
        order: 25,
        label: () => "ChatGPT"
      },
      Page
    )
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
return module.exports;}});

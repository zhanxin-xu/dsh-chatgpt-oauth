import * as React from "react";
type Point = { x: number; y: number };
const key = "dsh-chatgpt.usage-position.v1";
const clamp = (v: number) => Math.max(0, Math.min(1, v));
function read(): Point | null {
  try {
    const p = JSON.parse(localStorage.getItem(key) ?? "null");
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y))
      return { x: clamp(p.x), y: clamp(p.y) };
  } catch {}
  return null;
}
export function coordinates(
  p: Point | null,
  w: number,
  h: number,
  anchor?: Point,
) {
  const width = Math.max(0, w - 66),
    height = Math.max(0, h - 100);
  const x = p ? 16 + width * p.x : (anchor?.x ?? w - 50) - 42;
  const y = p ? 50 + height * p.y : (anchor?.y ?? h - 50);
  return {
    left: Math.round(Math.max(0, Math.min(w - 42, Math.max(8, x)))),
    top: Math.round(Math.max(0, Math.min(h - 42, Math.max(42, y)))),
  };
}
export function usePosition(close: () => void) {
  const [pos, set] = React.useState<Point | null>(read);
  const [anchor, sync] = React.useState<Point>();
  const [size, resize] = React.useState(() => [innerWidth, innerHeight]);
  const drag = React.useRef<{
    start: Point;
    offset: Point;
    id: number;
    next?: Point;
  } | null>(null);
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
        '[data-slot-item="experimental-inspector.launcher"] button,button[aria-label*="Host CPU"],button[aria-label*="CPU 采样"]',
      );
      const rect = target?.getBoundingClientRect();
      const next =
        rect?.width && rect.width < 60
          ? { x: rect.left, y: rect.top }
          : undefined;
      sync((old) => (old?.x === next?.x && old?.y === next?.y ? old : next));
    }
    follow();
    const t = setInterval(follow, 900);
    return () => clearInterval(t);
  }, [pos]);
  function save(p: Point | null) {
    set(p);
    try {
      if (p) localStorage.setItem(key, JSON.stringify(p));
      else localStorage.removeItem(key);
    } catch {}
  }
  function finish(e: React.PointerEvent<HTMLButtonElement>) {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    if (drag.current.next) save(drag.current.next);
    drag.current = null;
    move(false);
  }
  const handlers: React.HTMLAttributes<HTMLButtonElement> = {
    onPointerDown(e) {
      if (e.button !== 0 || !e.isPrimary) return;
      const r = e.currentTarget.getBoundingClientRect();
      moved.current = false;
      drag.current = {
        id: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        offset: { x: e.clientX - r.left, y: e.clientY - r.top },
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
      if (
        !d.next &&
        Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) <
          (e.pointerType === "touch" ? 9 : 4)
      )
        return;
      if (!d.next) {
        close();
        move(true);
        moved.current = true;
      }
      d.next = {
        x: clamp((e.clientX - d.offset.x - 16) / Math.max(1, innerWidth - 66)),
        y: clamp(
          (e.clientY - d.offset.y - 50) / Math.max(1, innerHeight - 100),
        ),
      };
      set(d.next);
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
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
    custom: !!pos,
  };
}

import * as React from "react";
import { route } from "./route.js";
type Current = { provider: string; model: string };
/** The part of DSH's model directory that tells what a conversation uses. */
export type Directory = {
  subscribe(listener: () => void): () => void;
  getSnapshot(): { current?: Current; groups?: unknown };
};
export type FastState = {
  fast?: boolean;
  error?: string;
  models?: { slug: string; fast?: boolean }[];
};
const style = `
.dsh-chatgpt-fast{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:8px;background:none;color:inherit;opacity:.55;cursor:pointer;transition:background .15s,opacity .15s}
.dsh-chatgpt-fast:hover{opacity:1;background:color-mix(in srgb,currentColor 8%,transparent)}
.dsh-chatgpt-fast[aria-pressed=true]{opacity:1;color:#d9952b}
.dsh-chatgpt-fast:focus-visible{outline:2px solid currentColor;outline-offset:1px}
`;
/** A lightning switch beside the model picker, for models that offer Fast mode. */
export function FastButton({
  directory,
  call,
}: {
  directory: Directory;
  call: (op: string, payload?: object) => Promise<FastState>;
}) {
  const { current, groups } = React.useSyncExternalStore(
    React.useCallback((fn: () => void) => directory.subscribe(fn), [directory]),
    () => directory.getSnapshot(),
  );
  const [state, set] = React.useState<FastState>({});
  const [busy, wait] = React.useState(false);
  const [failed, fail] = React.useState("");
  const mine = current?.provider === route;
  React.useEffect(() => {
    if (!mine) return;
    let gone = false;
    call("status").then(
      (next) => !gone && set(next),
      () => {},
    );
    return () => {
      gone = true;
    };
    // A new catalog also means the plugin may have just finished connecting.
  }, [mine, current?.model, groups]);
  if (
    !mine ||
    typeof state.fast !== "boolean" ||
    !state.models?.some((m) => m.slug === current.model && m.fast)
  )
    return null;
  async function toggle() {
    if (busy) return;
    wait(true);
    try {
      const next = await call("fast", { enabled: !state.fast });
      set(next);
      fail(next.error ?? "");
    } catch {
      fail("操作没有成功，请重试。");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <style>{style}</style>
      <button
        type="button"
        className="dsh-chatgpt-fast"
        aria-label="Fast 模式"
        aria-pressed={state.fast}
        title={
          failed ||
          (state.fast
            ? "Fast 模式已开启：回复更快，更耗套餐额度"
            : "开启 Fast 模式：回复更快，更耗套餐额度")
        }
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void toggle()}
      >
        <svg
          aria-hidden
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill={state.fast ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        >
          <path d="M9 1.8 3.2 9h4l-.7 5.2L12.8 7H8.6L9 1.8Z" />
        </svg>
      </button>
    </>
  );
}

import type { Limit } from "./quota.js";

function period(row: Limit) {
  return (
    row.minutes ??
    (
      {
        "5 小时用量上限": 300,
        每日限额: 1440,
        每周限额: 10080,
        每月限额: 43200,
      } as Record<string, number>
    )[row.label] ??
    Infinity
  );
}
export const center = 16;
export const radius = 12.5;
// Angles are degrees clockwise from 3 o'clock; a negative sweep runs counterclockwise.
function track(from: number, sweep: number) {
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return [Math.cos(rad), Math.sin(rad)]
      .map((v) => (center + radius * v).toFixed(4))
      .join(" ");
  };
  // Two halves, because one SVG arc command cannot draw a full circle.
  const arc = (to: number) =>
    `A${radius} ${radius} 0 0 ${sweep > 0 ? 1 : 0} ${point(to)}`;
  return `M${point(from)} ${arc(from + sweep / 2)} ${arc(from + sweep)}`;
}
// Same geometry as Codex: a small upper and a large lower arc with 30 degree gaps.
// Both start on the left, so a shrinking fill only ever retreats from the right end.
const upper = track(-140, 100);
const lower = track(-170, -200);
const full = track(-90, 360);
export function arcs(rows: Limit[]) {
  const windows = rows
    .filter(
      (r): r is Limit & { remaining: number } =>
        r.remaining !== undefined &&
        Number.isFinite(r.remaining) &&
        r.remaining >= 0 &&
        r.remaining <= 100 &&
        r.label !== "工作空间额度" &&
        r.label !== "额外额度",
    )
    .sort((a, b) => period(a) - period(b))
    .slice(0, 2);
  const split = windows.length === 2;
  return windows.map((row, i) => ({
    row,
    path: split ? (i === 0 ? upper : lower) : full,
    remaining: row.remaining,
    low: row.remaining < 15,
    position: split ? (i === 0 ? "上弧" : "下弧") : "单环",
  }));
}

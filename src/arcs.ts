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
  // Two 158.4 degree tracks leave a gap on each side. Each fill shrinks symmetrically.
  return windows.map((row, i) => {
    const span = split ? 44 : 100;
    const fill = (span * row.remaining) / 100;
    const center = i === 0 ? -90 : 90;
    return {
      row,
      span,
      fill,
      trackStart: split ? center - span * 1.8 : -90,
      start: split ? center - fill * 1.8 : -90,
      color:
        row.remaining <= 10
          ? "#e45858"
          : row.remaining <= 30
            ? "#ec972f"
            : "currentColor",
      position: split ? (i === 0 ? "上弧" : "下弧") : "单环",
    };
  });
}

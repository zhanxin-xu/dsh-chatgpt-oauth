// Only consume explicit plan windows. RPM/TPM headers are unrelated.
export type Limit = {
  label: string;
  minutes?: number;
  remaining?: number;
  balance?: number;
  reset?: number;
};
export type Snapshot = {
  connected?: boolean;
  source?: "codex";
  notice?: string;
  usage?: { requests: number; input: number; output: number };
  rows: Limit[];
  checked?: number;
  blocked?: boolean;
};
function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}
function num(v: unknown) {
  if (
    typeof v !== "number" &&
    (typeof v !== "string" || !/^\d+(\.\d+)?$/.test(v.trim()))
  )
    return;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
function label(minutes: number | undefined, key: string) {
  if (minutes && minutes > 0) {
    if (minutes === 1440) return "每日限额";
    if (minutes === 10080) return "每周限额";
    if (minutes === 43200 && key !== "monthly") return "30 天限额";
    if (minutes % 1440 === 0) return minutes / 1440 + " 天限额";
    if (minutes % 60 === 0) return minutes / 60 + " 小时用量上限";
    return minutes + " 分钟限额";
  }
  return (
    {
      primary: "主限额",
      secondary: "次限额",
      daily: "每日限额",
      weekly: "每周限额",
      monthly: "每月限额",
      workspace: "工作空间额度",
      credits: "额外额度",
    } as Record<string, string>
  )[key];
}
export function readRows(payload: unknown, now = Date.now()) {
  const data = obj(payload),
    rows: Limit[] = [];
  for (const key of [
    "primary",
    "secondary",
    "daily",
    "weekly",
    "monthly",
    "workspace",
    "credits",
  ]) {
    const v = obj(data[key] ?? data[key + "_window"]);
    const used = num(v.used_percent),
      remaining =
        num(v.remaining_percent) ??
        (used !== undefined ? 100 - used : undefined);
    const balance = num(v.balance);
    if (
      (remaining === undefined && balance === undefined) ||
      (remaining !== undefined && (remaining < 0 || remaining > 100))
    )
      continue;
    const sec = num(v.limit_window_seconds ?? v.window_seconds);
    const mins =
      num(v.window_minutes ?? v.limit_window_minutes) ??
      (sec ? sec / 60 : undefined);
    const epoch = num(v.reset_at ?? v.resets_at),
      after = num(v.reset_after_seconds);
    const reset =
      epoch !== undefined
        ? epoch < 1e12
          ? epoch * 1000
          : epoch
        : after !== undefined
          ? now + after * 1000
          : undefined;
    const title = label(
      ["primary", "secondary"].includes(key) ? mins : undefined,
      key,
    );
    if (reset !== undefined && reset <= now) continue;
    rows.push({ label: title, remaining, balance, reset, minutes: mins });
  }
  return rows;
}
export class Quota {
  private state: Snapshot = { rows: [] };
  private seen = 0;
  private usage = { requests: 0, input: 0, output: 0 };
  totals() {
    return { ...this.usage };
  }
  snapshot(now = Date.now()): Snapshot {
    const { checked, blocked, rows } = this.state;
    if (!checked || now - checked >= 15 * 60_000) return { rows: [] };
    return {
      checked,
      blocked,
      rows: rows.filter((r) => r.reset === undefined || r.reset > now),
    };
  }
  private record(rows: Limit[], seq: number, blocked = false) {
    if (seq < this.seen) return;
    this.seen = seq;
    this.state = { rows, checked: Date.now(), blocked };
  }
  headers(h: Headers, seq: number) {
    for (const prefix of ["x-codex", "x-chatgpt"]) {
      const payload: Record<string, unknown> = {};
      for (const key of [
        "primary",
        "secondary",
        "weekly",
        "monthly",
        "daily",
        "workspace",
        "credits",
      ]) {
        const get = (suffix: string) =>
          h.get(prefix + "-" + key + "-" + suffix);
        payload[key] = {
          used_percent: get("used-percent"),
          remaining_percent: get("remaining-percent"),
          window_minutes: get("window-minutes"),
          reset_at: get("reset-at"),
          reset_after_seconds: get("reset-after-seconds"),
          balance:
            get("balance") ??
            (key === "credits" ? h.get(prefix + "-credits-balance") : null),
        };
      }
      const rows = readRows(payload);
      if (rows.length) {
        this.record(rows, seq);
        return;
      }
    }
    if (seq > this.seen) {
      // Missing headers do not invalidate a fresh snapshot or extend its TTL.
      if (this.snapshot().rows.length) this.seen = seq;
      else this.record([], seq);
    }
  }
  event(raw: unknown, seq: number) {
    const event = obj(raw),
      response = obj(event.response),
      error = obj(event.error ?? response.error ?? event);
    if (
      error.code === "subscription_sharing_usage_limit_exceeded" ||
      error.code === "subscription_sharing_usage_unavailable"
    ) {
      this.record([], seq, true);
      return;
    }
    if (event.type === "response.completed") {
      const u = obj(response.usage),
        input = num(u.input_tokens),
        output = num(u.output_tokens);
      if (input !== undefined && output !== undefined) {
        this.usage.requests++;
        this.usage.input += input;
        this.usage.output += output;
      }
    }
    const limits = event.rate_limits ?? response.rate_limits;
    if (!limits) return;
    const rows = readRows({
      ...obj(limits),
      credits: event.credits ?? obj(limits).credits,
    });
    if (rows.length) this.record(rows, seq);
  }
}
export function countdown(reset: number | undefined, now: number) {
  if (reset === undefined) return "未提供重置时间";
  const mins = Math.ceil((reset - now) / 60000);
  if (mins <= 0) return "等待更新";
  const days = Math.floor(mins / 1440),
    hours = Math.floor((mins % 1440) / 60);
  return (
    [
      days && days + " 天",
      hours && hours + " 小时",
      mins % 60 && (mins % 60) + " 分钟",
    ]
      .filter(Boolean)
      .join(" ") + "后重置"
  );
}
export function summary(s: Snapshot) {
  const values = s.rows.flatMap((r) =>
    r.remaining === undefined ? [] : [r.remaining],
  );
  return values.length ? Math.min(...values) : undefined;
}

export function shouldReadCodex(s: Snapshot, lastAttempt: number, now: number) {
  if (!s.connected || s.blocked || now - lastAttempt < 60000) return false;
  if (s.source === "codex") return !s.checked || now - s.checked >= 5 * 60000;
  return !s.rows.length;
}

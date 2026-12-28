import test from "node:test";
import assert from "node:assert/strict";
import {
  shouldReadCodex,
  Quota,
  readRows,
  countdown,
  summary,
} from "../src/quota.js";
test("weekly and monthly without hourly; distinguish zero and omitted", () => {
  const rows = readRows({
    weekly: { used_percent: 10 },
    monthly: { remaining_percent: 49 },
    workspace: { balance: 0 },
  });
  assert.deepEqual(
    rows.map((r) => r.label),
    ["每周限额", "每月限额", "工作空间额度"],
  );
  assert.equal(summary({ rows }), 49);
  assert.equal(rows[2].balance, 0);
  assert.equal(
    summary({ rows: readRows({ weekly: { used_percent: 100 } }) }),
    0,
  );
  assert.equal(
    summary({ rows: readRows({ weekly: { used_percent: 101 } }) }),
    undefined,
  );
});
test("header windows and countdown per row, no API rate-limit inference", () => {
  const q = new Quota();
  q.headers(new Headers({ "x-ratelimit-remaining-tokens": "42" }), 1);
  assert.equal(q.snapshot().rows.length, 0);
  q.headers(
    new Headers({
      "x-codex-primary-used-percent": "51",
      "x-codex-primary-window-minutes": "300",
      "x-codex-primary-reset-after-seconds": "10620",
      "x-codex-secondary-window-minutes": "10080",
      "x-codex-secondary-used-percent": "10",
    }),
    2,
  );
  const { rows, checked } = q.snapshot();
  assert.equal(rows[0].label, "5 小时用量上限");
  assert.equal(countdown(rows[0].reset, checked!), "2 小时 57 分钟后重置");
  assert.equal(rows[1].label, "每周限额");
  assert.equal(countdown(rows[1].reset, checked!), "未提供重置时间");
  assert.deepEqual(q.snapshot(checked! + 900000).rows, []);
});
test("newer stream wins, expiration and plan error never fabricate zero", () => {
  const q = new Quota();
  q.event(
    {
      rate_limits: {
        primary: {
          limit_window_seconds: 604800,
          used_percent: 4,
          reset_after_seconds: 30,
        },
      },
    },
    3,
  );
  q.event({ rate_limits: { secondary: { used_percent: 100 } } }, 1);
  assert.equal(summary(q.snapshot()), 96);
  assert.equal(q.snapshot(Date.now() + 31000).rows.length, 0);
  q.event(
    {
      response: {
        error: { code: "subscription_sharing_usage_limit_exceeded" },
      },
    },
    4,
  );
  assert.ok(q.snapshot().blocked);
  assert.equal(summary(q.snapshot()), undefined);
});
import { codexRows } from "../src/codex.js";
test("Codex reference windows never borrow another bucket", () => {
  const rows = codexRows({
    rateLimitsByLimitId: {
      codex: {
        primary: {
          usedPercent: 31,
          windowDurationMins: 10080,
          resetsAt: Math.floor(Date.now() / 1000) + 12345,
        },
      },
    },
  });
  assert.equal(rows[0].remaining, 69);
  assert.equal(rows[0].label, "每周限额");
  assert.deepEqual(
    codexRows({
      rateLimits: { limitId: "other", primary: { usedPercent: 10 } },
    }),
    [],
  );
});
test("measure response tokens separately from subscription percentages", () => {
  const q = new Quota();
  q.event(
    {
      type: "response.completed",
      response: { usage: { input_tokens: 150, output_tokens: 25 } },
    },
    1,
  );
  assert.deepEqual(q.totals(), { requests: 1, input: 150, output: 25 });
  assert.equal(summary(q.snapshot()), undefined);
});
import { arcs } from "../src/arcs.js";
test("shorter window above longer, each with independent progress and color", () => {
  const rows = readRows({
    primary: { window_minutes: 10080, remaining_percent: 90 },
    secondary: { window_minutes: 300, remaining_percent: 10 },
  });
  const [upper, lower] = arcs(rows);
  assert.equal(upper.row.label, "5 小时用量上限");
  assert.equal(upper.fill, 4.4);
  assert.equal(upper.color, "#e45858");
  assert.equal(lower.fill, 39.6);
  assert.equal(lower.color, "currentColor");
  assert.equal(lower.position, "下弧");
  assert.equal(upper.start + upper.fill * 1.8, -90);
  assert.equal(lower.start + lower.fill * 1.8, 90);
});
test("one window uses full track; balance and missing values do not draw progress", () => {
  assert.deepEqual(arcs([]), []);
  assert.deepEqual(arcs(readRows({ credits: { balance: 0 } })), []);
  const [only] = arcs(readRows({ weekly: { remaining_percent: 0 } }));
  assert.equal(only.span, 100);
  assert.equal(only.fill, 0);
  assert.equal(
    arcs(
      readRows({
        monthly: { remaining_percent: 20 },
        weekly: { remaining_percent: 100 },
      }),
    )[1].color,
    "#ec972f",
  );
});

test("empty headers retain recent limits without extending their lifetime", () => {
  const q = new Quota();
  q.headers(new Headers({ "x-codex-weekly-remaining-percent": "65" }), 1);
  const first = q.snapshot();
  q.headers(new Headers(), 2);
  assert.equal(summary(q.snapshot()), 65);
  assert.equal(q.snapshot().checked, first.checked);
  assert.deepEqual(q.snapshot(first.checked! + 900000).rows, []);
});
test("session refresh skips native limits, blocked accounts and recent attempts", () => {
  const now = 2000000,
    s = { connected: true, rows: [] };
  assert.equal(shouldReadCodex(s, 0, now), true);
  assert.equal(shouldReadCodex({ ...s, connected: false }, 0, now), false);
  assert.equal(shouldReadCodex({ ...s, blocked: true }, 0, now), false);
  assert.equal(shouldReadCodex(s, now - 59000, now), false);
  const native = { ...s, rows: [{ label: "每周限额", remaining: 50 }] };
  assert.equal(shouldReadCodex(native, 0, now), false);
  const codex = { ...native, source: "codex" as const, checked: now - 299999 };
  assert.equal(shouldReadCodex(codex, 0, now), false);
  assert.equal(shouldReadCodex(codex, 0, now + 1), true);
});

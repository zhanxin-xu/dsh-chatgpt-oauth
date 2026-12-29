import test from "node:test";
import assert from "node:assert/strict";
import { Quota, readRows, countdown, summary } from "../src/quota.js";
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
test("shorter window on the small upper arc, longer on the large lower arc", () => {
  const rows = readRows({
    primary: { window_minutes: 10080, remaining_percent: 90 },
    secondary: { window_minutes: 300, remaining_percent: 10 },
  });
  const [upper, lower] = arcs(rows);
  assert.equal(upper.row.label, "5 小时用量上限");
  assert.deepEqual([upper.remaining, upper.low], [10, true]);
  assert.deepEqual([lower.remaining, lower.low], [90, false]);
  const ends = (path: string) => {
    const n = path.match(/-?[\d.]+/g)!.map(Number);
    return { start: n.slice(0, 2), end: n.slice(-2), middle: n.slice(7, 9) };
  };
  const u = ends(upper.path),
    l = ends(lower.path);
  // Fills are drawn from the path start: left for both, so they retreat from the right.
  assert.ok(u.start[0] < 16 && u.end[0] > 16 && u.middle[1] < 16);
  assert.ok(l.start[0] < 16 && l.end[0] > 16 && l.middle[1] > 16);
  // The lower arc spans further than the upper one.
  assert.ok(l.start[0] < u.start[0] && l.end[0] > u.end[0]);
});
test("one window uses the full ring; balance and missing values do not draw progress", () => {
  assert.deepEqual(arcs([]), []);
  assert.deepEqual(arcs(readRows({ credits: { balance: 0 } })), []);
  const [only] = arcs(readRows({ weekly: { remaining_percent: 0 } }));
  assert.equal(only.position, "单环");
  assert.equal(only.remaining, 0);
  const n = only.path.match(/-?[\d.]+/g)!.map(Number);
  assert.deepEqual(n.slice(0, 2), n.slice(-2));
  const at = (p: number) =>
    arcs(readRows({ weekly: { remaining_percent: p } }))[0].low;
  assert.deepEqual([at(15), at(14)], [false, true]);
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

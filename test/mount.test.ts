import test from "node:test";
import assert from "node:assert/strict";
import { mount, type Host } from "../src/mount.js";
import type { Context } from "../src/index.js";

type Created = Parameters<Host["on"]>[1];
const settle = () => new Promise((r) => setImmediate(r));
function host(options: { ready?: boolean; patience?: number } = {}) {
  let connection: Context["connection"] | undefined;
  let boot: (() => void) | undefined, inject!: (ctx: Context) => void;
  let created: Created | undefined, dispose: (() => void) | undefined;
  const runs: { ctx: Context; stopped: boolean; finish: () => void }[] = [];
  const llm = {} as Context["llm"];
  mount(
    {
      llm,
      get: ((name: string) =>
        name === "connection"
          ? connection
          : options.ready === false
            ? undefined
            : {
                onReady: (f: () => void) => {
                  boot = f;
                  return () => (boot = undefined);
                },
              }) as Host["get"],
      inject: (_, f) => (inject = f),
      on: (_, f) => (created = f),
      effect: (f) => {
        dispose = f();
      },
    },
    (ctx) =>
      new Promise((resolve) => {
        const run = {
          ctx,
          stopped: false,
          finish: () => resolve({ connected: true, error: "" }),
        };
        ctx.effect(() => () => {
          run.stopped = true;
        });
        runs.push(run);
      }),
    options.patience,
  );
  return {
    runs,
    boot: () => boot?.(),
    connect(value: Partial<Context["connection"]> = {}) {
      connection = { rpc: { handle() {} }, ...value };
      inject({ llm, connection, effect: () => {} });
    },
    created: (signal?: AbortSignal) => created?.({ signal }),
    dispose: () => dispose?.(),
  };
}

test("terminal profile starts after boot and holds the first session", async () => {
  const h = host();
  let opened = false;
  const session = h.created()!.then(() => (opened = true));
  await settle();
  assert.equal(h.runs.length, 0);
  h.boot();
  assert.equal(h.runs.length, 1);
  await settle();
  assert.equal(opened, false);
  h.runs[0].finish();
  // Cordis stops a serial event at the first listener returning a value.
  assert.equal(await h.created(), undefined);
  await session;
  h.dispose();
  assert.equal(h.runs[0].stopped, true);
});
test("browser profile passes its own connection and never holds sessions", () => {
  const h = host();
  h.connect({ allowsRemoteAuthorities: true });
  h.boot();
  assert.equal(h.runs.length, 1);
  assert.equal(h.runs[0].ctx.connection.allowsRemoteAuthorities, true);
  assert.equal(h.created(), undefined);
});
test("a late connection replaces the terminal mode", () => {
  const h = host();
  h.boot();
  h.connect();
  assert.deepEqual(
    h.runs.map((r) => r.stopped),
    [true, false],
  );
});
test("a slow listing or a cancelled session does not block forever", async () => {
  const h = host({ patience: 20 });
  h.boot();
  await h.created();
  const slow = host({ patience: 60_000 });
  const abort = new AbortController();
  const session = slow.created(abort.signal);
  abort.abort();
  await session;
});
test("DSH without a readiness signal stays web-only", () => {
  const h = host({ ready: false });
  h.boot();
  assert.equal(h.runs.length, 0);
  assert.equal(h.created(), undefined);
  h.connect();
  assert.equal(h.runs.length, 1);
});

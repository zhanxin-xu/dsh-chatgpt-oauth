import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { install } from "../src/index.js";
import type { Adapter, Starting } from "../src/adapter.js";
import { filePrefs, hiddenList, memoryPrefs } from "../src/prefs.js";
import type { Snapshot } from "../src/quota.js";

type Args = Parameters<typeof install>;
type Reply = { ok: boolean; value: Record<string, any> };
const settle = () => new Promise((r) => setImmediate(r));
async function host(
  options: { prefs?: Args[2]; read?: Args[3]; replace?: boolean } = {},
) {
  let handle!: (op: string, input: unknown, s: AbortSignal) => Promise<unknown>;
  const announced: Adapter[] = [];
  install(
    {
      llm: {
        registerAdapter: (_, source) => {
          const adapter = source as Adapter;
          announced.push(adapter);
          const off = () => {};
          return options.replace === false
            ? off
            : Object.assign(off, { replace: () => announced.push(adapter) });
        },
      },
      effect: () => {},
      connection: {
        rpc: {
          handle: (_, f) => {
            handle = f;
          },
        },
      },
    },
    {
      getSession: async () => ({
        status: "connected",
        sharing: true,
        identity: { email: "a@example.com" },
      }),
      listModels: async () => [
        { slug: "one", displayName: "One", fast: true },
        { slug: "two", displayName: "Two" },
      ],
      hostToken: async () => "stub",
    } as unknown as Args[1],
    options.prefs,
    options.read,
  );
  const call = async (op: string, input: unknown = {}) =>
    (await handle(op, input, new AbortController().signal)) as Reply;
  while ((await call("status")).value.busy) await settle();
  // Drop the stand-in that answers while the first model list loads.
  announced.shift();
  return { call, announced };
}
const ids = async (a: Adapter) => (await a.listModels()).map((m) => m.id);

for (const replace of [true, false])
  test(`model selection keeps the running adapter (replace: ${replace})`, async () => {
    const { call, announced } = await host({ replace });
    const adapter = announced[0];
    assert.deepEqual(await ids(adapter), ["one", "two"]);
    const { value } = await call("models", { hidden: ["one"] });
    assert.deepEqual(value.hidden, ["one"]);
    assert.equal(value.models.length, 2);
    assert.deepEqual(await ids(adapter), ["two"]);
    // DSH is told once, about the same adapter, and nothing in flight is aborted.
    assert.deepEqual(
      announced.map((a) => a === adapter),
      [true, true],
    );
    assert.equal(adapter.stop.signal.aborted, false);
    assert.equal((await adapter.resolveModel("dsh-chatgpt", "one")).id, "one");
    await call("models", { hidden: [] });
    assert.deepEqual(await ids(adapter), ["one", "two"]);
  });
test("invalid or unsaved selections change nothing", async () => {
  const prefs = {
    ...memoryPrefs(),
    write: async () => {
      throw Error("disk");
    },
  };
  const { call, announced } = await host({ prefs });
  assert.equal((await call("models", { hidden: "one" })).ok, false);
  assert.equal((await call("search", { enabled: "yes" })).ok, false);
  assert.equal((await call("fast", {})).ok, false);
  assert.match(
    (await call("search", { enabled: true })).value.error,
    /无法保存/,
  );
  const { value } = await call("models", { hidden: ["one"] });
  assert.match(value.error, /无法保存/);
  assert.deepEqual(value.hidden, []);
  assert.deepEqual(await ids(announced[0]), ["one", "two"]);
});
test("selection survives a restart; missing file selects everything", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dsh-test-"));
  try {
    const prefs = filePrefs(join(dir, "nested"));
    assert.deepEqual(await prefs.read(), {
      hidden: [],
      search: false,
      fast: false,
    });
    await (await host({ prefs })).call("models", { hidden: ["two"] });
    const next = await host({ prefs: filePrefs(join(dir, "nested")) });
    assert.deepEqual(await ids(next.announced[0]), ["one"]);
    const file = join(dir, "nested", "models.json");
    assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
      hidden: ["two"],
      search: false,
      fast: false,
    });
    // Each setting is saved without losing the other; older files stay valid.
    await next.call("search", { enabled: true });
    await next.call("fast", { enabled: true });
    assert.deepEqual(await prefs.read(), {
      hidden: ["two"],
      search: true,
      fast: true,
    });
    await next.call("models", { hidden: [] });
    await next.call("search", { enabled: false });
    assert.deepEqual(await prefs.read(), {
      hidden: [],
      search: false,
      fast: true,
    });
    await writeFile(file, '{"hidden":["one"]}');
    assert.deepEqual(await prefs.read(), {
      hidden: ["one"],
      search: false,
      fast: false,
    });
    await writeFile(file, '{"hidden":1}');
    await assert.rejects(prefs.read());
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  assert.equal(hiddenList([1]), undefined);
  assert.deepEqual(hiddenList(["a", "a"]), ["a"]);
});
test("Fast mode applies at once, only to models that offer it", async (t) => {
  const sent: Record<string, unknown>[] = [];
  t.mock.method(globalThis, "fetch", async (_: unknown, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return Response.json(
      { detail: "Unsupported service_tier: priority" },
      { status: 400 },
    );
  });
  const { call, announced } = await host();
  const ask = async (model: string) => {
    let last: any;
    for await (const event of announced[0].stream({
      provider: "dsh-chatgpt",
      model,
      messages: [],
    }))
      last = event;
    return last.reason.failure.message as string;
  };
  assert.equal((await call("status")).value.fast, false);
  await ask("one");
  assert.equal((await call("fast", { enabled: true })).value.fast, true);
  // A refusal is reported as is instead of silently running at normal speed.
  assert.match(await ask("one"), /Fast 模式/);
  await ask("two");
  assert.deepEqual(
    sent.map((body) => body.service_tier),
    [undefined, "priority", undefined],
  );
});
for (const sharing of [true, false])
  test(`a request during startup waits for the outcome (signed in: ${sharing})`, async () => {
    let list!: (models: object[]) => void,
      registered: Adapter | Starting | undefined;
    const done = install(
      {
        llm: {
          registerAdapter: (_, adapter) => {
            assert.equal(registered, undefined);
            registered = adapter;
            return () => (registered = undefined);
          },
        },
        effect: () => {},
        connection: { rpc: { handle: () => {} } },
      },
      {
        getSession: async () => ({ status: "connected", sharing }),
        listModels: () => new Promise((r) => (list = r)),
        hostToken: async () => "stub",
      } as unknown as Args[1],
    );
    // DSH may ask for the model as soon as it has enabled the plugin.
    const first = registered as unknown as Starting;
    const call = first.prepareCall("dsh-chatgpt", "one");
    const listed = first.listModels();
    const gone = first.prepareCall(
      "dsh-chatgpt",
      "one",
      AbortSignal.abort(Error("cancelled")),
    );
    await assert.rejects(gone, /cancelled/);
    if (!sharing) {
      await assert.rejects(call, /登录/);
      assert.deepEqual(await listed, []);
      await done;
      assert.equal(registered, undefined);
      return;
    }
    await settle();
    list([{ slug: "one", displayName: "One" }]);
    assert.equal((await call).model.id, "one");
    assert.equal((await listed)[0].id, "one");
    await done;
    assert.notEqual(registered, first);
  });
test("polling refreshes the balance by itself, once a minute", async (t) => {
  let now = Date.now(),
    reads = 0,
    next: () => Promise<Snapshot> = async () => ({ rows: [] });
  t.mock.method(Date, "now", () => now);
  const { call } = await host({
    read: () => {
      reads++;
      return next();
    },
  });
  const good = (remaining: number) => async (): Promise<Snapshot> => ({
    source: "codex",
    checked: now,
    rows: [{ label: "每周限额", remaining }],
  });
  const poll = async () => {
    await call("quota");
    await settle();
    return (await call("quota")).value;
  };
  next = good(69);
  assert.equal((await poll()).rows[0].remaining, 69);
  next = good(50);
  now += 59_000;
  assert.equal((await poll()).rows[0].remaining, 69);
  assert.equal(reads, 1);
  now += 2_000;
  assert.equal((await poll()).rows[0].remaining, 50);
  // A transient failure keeps the last numbers and retries a minute later.
  next = async () => {
    throw Error("timeout");
  };
  now += 61_000;
  assert.equal((await poll()).rows[0].remaining, 50);
  assert.equal(reads, 3);
  // A different account must not leave its predecessor's numbers on screen.
  next = async () => {
    throw Error("mismatch");
  };
  now += 61_000;
  const other = await poll();
  assert.deepEqual(other.rows, []);
  assert.match(other.notice, /账号不一致/);
  now += 61_000;
  await poll();
  assert.equal(reads, 4);
});

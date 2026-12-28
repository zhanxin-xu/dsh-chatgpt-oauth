import test from "node:test";
import assert from "node:assert/strict";
import { request, translate } from "../src/protocol.js";
import { Adapter, route, safeError } from "../src/adapter.js";
import { createChatGPT } from "../vendor/siwc/index.js";
import { vault } from "../src/vault.js";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { install } from "../src/index.js";
import type { ResponseStreamEvent } from "openai/resources/responses/responses";
const options = { provider: route, model: "demo", messages: [] };
test("both DSH tool history formats produce the same input", () => {
  const content = [{ type: "text" as const, text: "result" }];
  const a = request({
    ...options,
    messages: [
      {
        role: "user",
        content: [{ type: "tool-result", toolCallId: "a", content }],
      },
    ],
  });
  const b = request({
    ...options,
    messages: [{ role: "tool", toolCallId: "a", content }],
  });
  assert.deepEqual(a.input, b.input);
  assert.equal(a.store, false);
  assert.equal(a.stream, true);
  assert.equal("temperature" in a, false);
  assert.throws(() =>
    request({
      ...options,
      messages: [{ role: "user", content: [{ type: "image" }] }],
    }),
  );
});
test("missing terminal event and unexpected tools fail closed", async () => {
  async function* stream() {
    yield {
      type: "response.output_item.done",
      item: { type: "function_call", name: "bad" },
    } as ResponseStreamEvent;
  }
  await assert.rejects(
    Array.fromAsync(translate(stream(), new Set())),
    /unknown_tool/,
  );
  await assert.rejects(
    Array.fromAsync(translate((async function* () {})(), new Set())),
    /truncated/,
  );
});
test("cancellation prevents network access", async () => {
  const a = new Adapter([{ slug: "demo", displayName: "Demo" }], async () => {
    throw Error("cancel");
  });
  const chunks = await Array.fromAsync(
    a.stream({ ...options, signal: AbortSignal.abort() }),
  );
  assert.match(JSON.stringify(chunks), /aborted/);
  assert.match(safeError({ status: 429 }), /额度/);
});
function mockVault() {
  let saved: string | null = null;
  return vault(
    async () =>
      ({
        getPassword: async () => saved,
        setPassword: async (p: string) => {
          saved = p;
        },
      }) as Awaited<ReturnType<NonNullable<Parameters<typeof vault>[0]>>>,
  );
}
test("authenticated storage detects tampering", async () => {
  const v = mockVault(),
    data = await v.encrypt("secret");
  assert.equal(await v.decrypt(data), "secret");
  data[29] ^= 1;
  await assert.rejects(async () => v.decrypt(data));
});
test("official DevKit prepares real loopback, PKCE, host ID and consent; cancel before authorization", async () => {
  const storageDir = await mkdtemp(join(tmpdir(), "dsh-test-"));
  try {
    let url: URL | undefined;
    const client = createChatGPT({
      storageDir,
      credentialEncryption: mockVault(),
      appName: "DSH test",
      appId: "dsh-test",
      redirectPort: 0,
      sendHostId: true,
      openBrowser: (raw) => {
        url = new URL(raw);
        client.cancelSignIn();
      },
    });
    await assert.rejects(client.signIn());
    assert.ok(url);
    assert.equal(url.origin, "https://auth.openai.com");
    assert.equal(url.searchParams.get("client_id"), "dynamic_agent_client");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(url.searchParams.get("ext_agent_host_id"));
    assert.match(url.searchParams.get("scope")!, /chatgpt.tokens.use.direct/);
    assert.match(
      url.searchParams.get("redirect_uri")!,
      /^http:\/\/127\.0\.0\.1:/,
    );
  } finally {
    await rm(storageDir, { recursive: true, force: true });
  }
});
test("client bundle registers a native settings section", () => {
  let section = "";
  runInNewContext(readFileSync("dist/client.js", "utf8"), {
    window: {
      __ModuleLoader__: {
        load(m: {
          factory: (r: () => object) => { apply: (c: object) => void };
        }) {
          m.factory(() => ({ Component: class {} })).apply({
            connection: { rpc: {} },
            slots: {
              inject: (_: string, f: () => void) => f(),
              register: (o: { name: string }) => {
                if (o.name === "settings.section") section = o.name;
              },
            },
          });
        },
      },
    },
  });
  assert.equal(section, "settings.section");
});
test("non-owner cannot request login, status strips credentials", async () => {
  let handle!: Parameters<
    Parameters<typeof install>[0]["connection"]["rpc"]["handle"]
  >[1];
  let calls = 0;
  install(
    {
      llm: { registerAdapter: () => () => {} },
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
        status: "disconnected",
        sharing: false,
        credentials: "secret",
      }),
      signIn: async () => {
        calls++;
      },
    } as unknown as Parameters<typeof install>[1],
  );
  const signal = new AbortController().signal;
  assert.deepEqual(
    (
      (await handle("login", {}, signal, { principal: { kind: "guest" } })) as {
        ok: boolean;
      }
    ).ok,
    false,
  );
  assert.equal(calls, 0);
  assert.doesNotMatch(
    JSON.stringify(await handle("status", {}, signal)),
    /secret/,
  );
});
test("quota observer failures cannot break a successful response", async (t) => {
  const a = new Adapter(
    [{ slug: "demo", displayName: "Demo" }],
    async () => "stub",
  );
  a.quota.headers = a.quota.event = () => {
    throw Error("broken meter");
  };
  t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response('data: {"type":"response.completed","response":{}}\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
  );
  const chunks = await Array.fromAsync(a.stream(options));
  assert.deepEqual(chunks.at(-1), { type: "finish", reason: { kind: "stop" } });
});

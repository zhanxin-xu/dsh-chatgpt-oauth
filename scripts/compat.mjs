import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { install } from "../dist/index.js";
const req = createRequire(resolve(process.argv[2], "package.json"));
const load = (name) =>
  import(pathToFileURL(req.resolve("@deepseek-ai/" + name)));
const { Context } = await load("cordis");
const { LlmRuntime, BlockAssembler } = await load("dsh-llm");
const llm = new LlmRuntime(new Context());
let dispose, handler;
install(
  {
    llm,
    connection: {
      rpc: {
        handle(_, fn) {
          handler = fn;
        },
      },
    },
    effect(fn) {
      dispose = fn();
    },
  },
  {
    getSession: async () => ({ status: "connected", sharing: true }),
    listModels: async () => [{ slug: "gpt-5", displayName: "Demo" }],
    hostToken: async () => "offline",
    cancelSignIn() {},
  },
);
await new Promise((r) => setImmediate(r));
const provider = "dsh-chatgpt",
  model = "gpt-5";
assert.equal((await llm.listModels(provider))[0].id, model);
assert.equal((await llm.resolveModelInfo(provider, model)).provider, provider);
const result = await handler("status", {}, null, {
  principal: { kind: "owner" },
});
assert.equal(result.value.models.length, 1);
const select = async (hidden) => {
  const { value } = await handler("models", { hidden }, null, {
    principal: { kind: "owner" },
  });
  assert.equal(value.error, "");
  assert.deepEqual(value.hidden, hidden);
  return (await llm.listModels(provider)).map((m) => m.id);
};
let updates = 0;
llm.ctx.on("llm/adapters-updated", () => {
  updates++;
});
assert.deepEqual(await select([model]), []);
assert.ok(updates > 0);
assert.equal(llm.listProviders().length, 1);
assert.equal((await llm.resolveModelInfo(provider, model)).id, model);
assert.deepEqual(await select([]), [model]);
globalThis.fetch = async (url, init) => {
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(init.headers.authorization, "Bearer offline");
  const data = JSON.parse(init.body);
  assert.equal(data.store, false);
  assert.equal(data.tools[0].type, "namespace");
  const events = [
    { type: "response.output_text.delta", delta: "ok" },
    { type: "response.output_item.done", item: { type: "message" } },
    {
      type: "response.output_item.done",
      item: {
        type: "function_call",
        namespace: "dsh",
        name: "read",
        call_id: "c1",
        arguments: "{}",
      },
    },
    {
      type: "response.completed",
      response: { usage: { input_tokens: 5, output_tokens: 3 } },
    },
  ];
  return new Response(
    events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
    {
      headers: {
        "content-type": "text/event-stream",
        "x-codex-primary-used-percent": "51",
        "x-codex-primary-window-minutes": "300",
      },
    },
  );
};
const assembler = new BlockAssembler();
for await (const c of llm.stream({
  provider,
  model,
  messages: [{ role: "user", content: [{ type: "text", text: "hello" }] }],
  tools: [
    { name: "read", parameters: { type: "object" }, description: "read" },
  ],
}))
  assembler.push(c);
assert.deepEqual(assembler.finish, { kind: "tool-calls" });
assert.equal(assembler.blocks()[1].name, "read");
assert.equal(assembler.blocks()[0].text, "ok");
assert.equal(assembler.usage.outputTokens, 3);
const quota = await handler("quota", {}, null, {
  principal: { kind: "owner" },
});
assert.equal(quota.value.rows[0].remaining, 49);
assert.equal(quota.value.connected, true);
dispose();
assert.equal(llm.listProviders().length, 0);
console.log("DSH runtime passed", process.argv[2]);

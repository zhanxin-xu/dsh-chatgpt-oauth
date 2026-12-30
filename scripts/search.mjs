import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { install, mount } from "../dist/index.js";
const req = createRequire(resolve(process.argv[2], "package.json"));
const load = (name) =>
  import(pathToFileURL(req.resolve("@deepseek-ai/" + name)));
const { Context } = await load("cordis");
const { LlmRuntime } = await load("dsh-llm");
const { WebRuntime } = await load("dsh-web");
const root = new Context();
const llm = new LlmRuntime(root);
let handler;
const connection = {
  rpc: {
    handle(_, fn) {
      handler = fn;
    },
  },
};
const call = async (op, input = {}) =>
  (await handler(op, input, null, { principal: { kind: "owner" } })).value;
const auth = {
  getSession: async () => ({ status: "connected", sharing: true }),
  listModels: async () => [{ slug: "gpt-6-luna", displayName: "Luna" }],
  hostToken: async () => "offline",
  cancelSignIn() {},
};
const settle = () => new Promise((r) => setTimeout(r, 50));
let announced = 0;
root.on("web/providers-changed", () => {
  announced++;
});
// The plugin starts first; DSH mounts its web service afterwards.
const plugin = root.plugin({
  name: "dsh-chatgpt-oauth",
  apply(ctx) {
    void install(
      {
        llm,
        connection,
        effect: (fn) => ctx.effect(fn),
        inject: (names, fn) => ctx.inject(names, fn),
      },
      auth,
    );
  },
});
await settle();
// A search provider picked in DSH is overridden too.
root.plugin(WebRuntime, { searchProvider: "deepseek-search-api" });
await settle();
const web = root.get("web");
web.registerSearchProvider({
  id: "deepseek-search-api",
  available: () => true,
  ready: async () => false,
  search: async () => ({
    sources: [{ url: "https://deepseek.test/" }],
    truncated: false,
  }),
});
globalThis.fetch = async (url, init) => {
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(JSON.parse(init.body).tools[0].type, "web_search");
  const events = [
    {
      type: "response.output_item.done",
      item: {
        type: "web_search_call",
        action: {
          type: "search",
          sources: [
            { type: "url", url: "https://one.test/" },
            { type: "url", url: "https://two.test/" },
          ],
        },
      },
    },
    { type: "response.completed", response: { usage: {} } },
  ];
  return new Response(
    events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
};
const first = async (llmProvider) =>
  (await web.search({ query: "q", maxResults: 1, llmProvider })).sources;
const deepseek = [{ url: "https://deepseek.test/" }];
assert.ok(announced > 0);
// Off until chosen.
assert.equal((await call("status")).search, false);
assert.deepEqual(await first("dsh-chatgpt"), deepseek);
assert.equal((await call("search", { enabled: true })).search, true);
// Searching works for ChatGPT conversations without any DeepSeek credential.
assert.equal(await web.searchReady("dsh-chatgpt"), true);
assert.equal(await web.searchReady("other"), false);
assert.deepEqual(await first("dsh-chatgpt"), [{ url: "https://one.test/" }]);
assert.deepEqual(await first("openai"), deepseek);
assert.deepEqual(await first(), deepseek);
assert.equal((await call("search", { enabled: false })).search, false);
assert.deepEqual(await first("dsh-chatgpt"), deepseek);
await call("search", { enabled: true });
assert.deepEqual(await first("dsh-chatgpt"), [{ url: "https://one.test/" }]);
await plugin.dispose();
assert.deepEqual(await first("dsh-chatgpt"), deepseek);
// Terminal profiles have no settings page but honour the saved switch.
let boot;
root.provide("appReady", {
  onReady: (fn) => {
    boot = fn;
    return () => {};
  },
});
const terminal = root.plugin({
  name: "dsh-chatgpt-terminal",
  apply: (ctx) =>
    mount(
      {
        llm,
        get: (name) => root.get(name),
        inject: (names, fn) => ctx.inject(names, fn),
        on: () => {},
        effect: (fn) => ctx.effect(fn),
      },
      (host) =>
        install(host, auth, {
          read: async () => ({ hidden: [], search: true, fast: false }),
          write: async () => {},
        }),
    ),
});
await settle();
boot();
await settle();
assert.deepEqual(await first("dsh-chatgpt"), [{ url: "https://one.test/" }]);
assert.deepEqual(await first("openai"), deepseek);
await terminal.dispose();
assert.deepEqual(await first("dsh-chatgpt"), deepseek);
console.log("DSH web search follows the model", process.argv[2]);

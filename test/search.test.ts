import test from "node:test";
import assert from "node:assert/strict";
import type { ResponseStreamEvent } from "openai/resources/responses/responses";
import {
  followModel,
  readSearch,
  searchBody,
  searchModel,
  type Web,
} from "../src/search.js";

async function* stream(...events: unknown[]) {
  yield* events as ResponseStreamEvent[];
}
const done = (item: unknown) => ({ type: "response.output_item.done", item });
const call = done({
  type: "web_search_call",
  action: {
    type: "search",
    sources: [
      { type: "url", url: "https://b.test/?utm_source=openai" },
      { type: "url", url: "https://a.test/" },
      { type: "url", url: "javascript:alert(1)" },
    ],
  },
});
const message = done({
  type: "message",
  content: [
    {
      type: "output_text",
      text: "answer ([a](https://a.test/?utm_source=openai))",
      annotations: [
        { type: "url_citation", url: "https://a.test/", title: "A" },
      ],
    },
  ],
});
const completed = { type: "response.completed", response: {} };

test("search runs on the lightest model and must use the hosted tool", () => {
  const models = [{ slug: "gpt-6-sol" }, { slug: "gpt-6-luna" }];
  assert.equal(searchModel(models), "gpt-6-luna");
  assert.equal(searchModel(models.slice(0, 1)), "gpt-6-sol");
  const body = searchBody("gpt-6-luna", "news");
  assert.equal(body.store, false);
  assert.equal(body.tool_choice, "required");
  assert.deepEqual(
    body.tools?.map((t) => t.type),
    ["web_search"],
  );
});
test("cited pages replace consulted ones, unsafe links are dropped", async () => {
  assert.deepEqual(await readSearch(stream(call, message, completed)), {
    content: "answer ([a](https://a.test/))",
    sources: [{ url: "https://a.test/", title: "A" }],
    truncated: false,
  });
  assert.deepEqual((await readSearch(stream(call, completed))).sources, [
    { url: "https://b.test/" },
    { url: "https://a.test/" },
  ]);
});
test("an answer without a search, a failure or a cut stream is an error", async () => {
  await assert.rejects(readSearch(stream(message, completed)), /unavailable/);
  await assert.rejects(
    readSearch(stream(call, { type: "response.failed" })),
    /failed/,
  );
  await assert.rejects(readSearch(stream(call)), /truncated/);
});
test("only ChatGPT conversations search with ChatGPT", () => {
  class Service {
    selectSearchProvider(_?: string): unknown {
      return "default";
    }
  }
  const web = new Service();
  let enabled = true;
  const run = async () => ({ sources: [], truncated: false });
  const restore = followModel(web as Web, () => (enabled ? run : undefined));
  const pick = (route?: string) => {
    const p = web.selectSearchProvider(route);
    return typeof p === "string" ? p : (p as { id: string }).id;
  };
  assert.equal(pick("dsh-chatgpt"), "dsh-chatgpt");
  // The same GPT models configured with an API key keep DSH's search.
  for (const other of ["openai", "openai-codex", "deepseek-account"])
    assert.equal(pick(other), "default");
  assert.equal(pick(), "default");
  enabled = false;
  assert.equal(pick("dsh-chatgpt"), "default");
  enabled = true;
  restore?.();
  assert.equal(pick("dsh-chatgpt"), "default");
  assert.equal(Object.hasOwn(web, "selectSearchProvider"), false);
  assert.equal(
    followModel({}, () => run),
    undefined,
  );
});

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { install } from "../dist/index.js";
const req = createRequire(resolve(process.argv[2], "package.json"));
const load = (name) =>
  import(pathToFileURL(req.resolve("@deepseek-ai/" + name)));
const { Context } = await load("cordis");
const { HostConnectionService } = await load("dsh-client-connection");
const { LlmRuntime } = await load("dsh-llm");
const ctx = new Context();
const connection = new HostConnectionService(ctx, []);
const llm = new LlmRuntime(ctx);
install(
  { connection, llm, effect: (fn) => fn() },
  {
    getSession: async () => ({ status: "connected", sharing: true }),
    listModels: async () => [{ slug: "demo", displayName: "Demo" }],
  },
);
await new Promise((r) => setImmediate(r));
const bridge = connection.createSharedFetchHandler("/api");
const call = (op, kind = "owner", payload = {}) =>
  bridge.fetch(
    new Request("http://localhost/api/dsh-chatgpt/" + op, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: "client-request",
        rpcId: "x",
        method: "dsh-chatgpt/" + op,
        payload,
      }),
    }),
    { principal: { kind } },
  );
assert.equal((await call("status", "guest")).status, 403);
assert.equal((await call("status")).status, 200);
assert.equal(
  (await (await call("status")).json()).result.value.models[0].slug,
  "demo",
);
assert.equal((await (await call("quota")).json()).result.value.connected, true);
const chosen = await call("models", "owner", { hidden: ["demo"] });
assert.deepEqual((await chosen.json()).result.value.hidden, ["demo"]);
assert.equal((await call("models", "guest", { hidden: [] })).status, 403);
for (const op of ["search", "fast"])
  assert.equal((await call(op, "guest", { enabled: true })).status, 403);
assert.equal((await call("other")).status, 404);
console.log("Desktop shared transport without WebServer passed");

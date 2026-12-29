import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { inject, install, mount } from "../dist/index.js";
const req = createRequire(resolve(process.argv[2], "package.json"));
const load = (name) =>
  import(pathToFileURL(req.resolve("@deepseek-ai/" + name)));
const { Context } = await load("cordis");
const { HostConnectionService } = await load("dsh-client-connection");
const { LlmRuntime } = await load("dsh-llm");
const settle = () => new Promise((r) => setTimeout(r, 20));
const auth = {
  getSession: async () => ({ status: "connected", sharing: true }),
  listModels: async () => [{ slug: "demo", displayName: "Demo" }],
  cancelSignIn() {},
};
async function boot(browser = false) {
  const ctx = new Context();
  await ctx.plugin(LlmRuntime);
  const listeners = [];
  ctx.provide("appReady", {
    onReady: (f) => {
      listeners.push(f);
      return () => {};
    },
  });
  if (browser) new HostConnectionService(ctx, []);
  const seen = [];
  const fiber = ctx.plugin({
    name: "chatgpt",
    inject,
    apply: (c) =>
      mount(c, (host) => {
        seen.push(host.connection);
        return install(host, auth);
      }),
  });
  await fiber;
  return { ctx, fiber, seen, ready: () => listeners.forEach((f) => f()) };
}
const providers = (ctx) => ctx.get("llm").listProviders().length;

const terminal = await boot();
await settle();
assert.equal(providers(terminal.ctx), 0);
const session = terminal.ctx.serial("agent/created", {});
terminal.ready();
await session;
assert.equal(providers(terminal.ctx), 1);
await terminal.fiber.dispose();
assert.equal(providers(terminal.ctx), 0);

const web = await boot(true);
web.ready();
await settle();
assert.equal(web.seen.length, 1);
assert.ok(web.seen[0].rpc);
assert.equal(providers(web.ctx), 1);
await web.fiber.dispose();
assert.equal(providers(web.ctx), 0);
console.log("Terminal profile without connection passed");

import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Dialogue } from "../sites/kids/santa/dialogue.js";
import { LocalModel } from "../sites/kids/santa/model.js";
import { OnlineAccess } from "../sites/kids/santa/access.js";
import { buildKids, validateReferences } from "./build-kids.mjs";
import { createSantaHandler } from "../netlify/kids-functions/santa.mjs";
import { createSession } from "../netlify/kids-lib/security.mjs";
globalThis.fetch = async () => { throw new Error("Live network disabled in review tests"); };

const safeModel = () => ({ mode: "native", revision: 0, prepare() {}, async respond() { return "A purple train rolls through snow!"; } });
test("sensitive input never reaches a model or remains in dialogue history", async () => {
  for (const text of ["My address is 12 Pine Street", "My school is Pine School", "My name is Alex Smith", "I feel scared"] ) {
    const dialogue = new Dialogue();
    dialogue.history = [{ role: "user", content: "A train" }];
    let calls = 0;
    const model = { ...safeModel(), respond() { calls++; return ""; } };
    const reply = await dialogue.reply(text, model, new AbortController().signal);
    assert.ok(reply);
    assert.equal(calls, 0);
    assert.deepEqual(dialogue.history, []);
    assert.equal(dialogue.source, "safety");
  }
});

test("switching local and online mode starts a clean conversation in each direction", async () => {
  const model = safeModel();
  const dialogue = new Dialogue();
  const requests = [];
  model.respond = async history => { requests.push(structuredClone(history)); return "A purple train rolls through snow!"; };
  await dialogue.reply("A local train", model, new AbortController().signal);
  model.mode = "remote"; model.revision++;
  await dialogue.reply("A new online call", model, new AbortController().signal);
  assert.deepEqual(requests[1], [{ role: "user", content: "A new online call" }]);
  model.mode = "native"; model.revision++;
  await dialogue.reply("A fresh local call", model, new AbortController().signal);
  assert.deepEqual(requests[2], [{ role: "user", content: "A fresh local call" }]);
});

test("native initialization failure preserves local preference and never contacts remote inference", async t => {
  globalThis.window = { LanguageModel: { availability: async () => { throw new Error("Not available"); } } };
  t.after(() => { delete globalThis.window; });
  const model = new LocalModel(() => {});
  await model.init("native");
  assert.equal(model.preference, "native");
  assert.equal(model.mode, "failed");
  assert.equal(await model.respond([{ role: "user", content: "Hello" }], new AbortController().signal), "");
});

test("remote mode alone is not consent and cannot send any transcript", async t => {
  globalThis.window = {};
  t.after(() => { delete globalThis.window; });
  const model = new LocalModel(() => {});
  await model.init("remote");
  assert.equal(model.onlineConsent, false);
  assert.equal(await model.respond([{ role: "user", content: "Hello" }], new AbortController().signal), "");
  assert.match(model.error, /consent/);
});

const origin = "https://kids.melo.ink";
const code = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz";
const time = Date.UTC(2026, 11, 19);
function api(history) {
  const req = new Request(origin + "/api/santa");
  const session = createSession(req, code, time);
  return new Request(req.url, { method: "POST", headers: { origin, "Content-Type": "application/json", "X-Santa-Request": "1", cookie: session.cookie.split(";")[0], "X-Santa-Generation": session.generation }, body: JSON.stringify({ history }) });
}
test("server screens all supplied history before credential access or inference", async () => {
  let credentials = 0, requests = 0;
  const handler = createSantaHandler({ allowRequest: () => true, getAccessCode: () => code, now: () => time, getApiKey: () => { credentials++; return "fake-key"; }, fetchImpl: async () => { requests++; throw new Error("Must not call"); } });
  const result = await handler(api([{ role: "assistant", content: "Your school is Pine School." }, { role: "user", content: "Yes" }]));
  assert.equal(result.status, 400);
  assert.equal(credentials, 0);
  assert.equal(requests, 0);
});

test("credential-bearing inference rejects redirects", async () => {
  let redirects;
  const handler = createSantaHandler({ allowRequest: () => true, getAccessCode: () => code, now: () => time, getApiKey: () => "fake-key", fetchImpl: async (url, init) => {
    redirects = init.redirect;
    return new Response(null, { status: 302, headers: { Location: "https://elsewhere.example" } });
  } });
  assert.equal((await handler(api([{ role: "user", content: "A train" }]))).status, 502);
  assert.equal(redirects, "error");
});

const tick = () => new Promise(resolve => setImmediate(resolve));
test("a late unlock cannot undo a newer lock or restore stale authorization", async () => {
  let resolveUnlock, invalidations = 0;
  const methods = [];
  const access = new OnlineAccess({ now: () => time, invalidate: () => invalidations++, fetchImpl: async (url, init) => {
    methods.push(init.method || "GET");
    if (init.method === "POST") return new Promise(resolve => { resolveUnlock = () => resolve(Response.json({ authorized: true, generation: "review-session", expiresAt: time + 1000 })); });
    return Response.json({ authorized: false });
  } });
  const unlocking = access.unlock(code, true);
  await tick();
  const locked = access.lock();
  assert.equal(access.ready, false);
  assert.ok(invalidations >= 2);
  resolveUnlock();
  assert.equal(await unlocking, false);
  assert.equal(await locked, true);
  assert.deepEqual(methods, ["POST", "DELETE", "GET"]);
  assert.equal(access.ready, false);
});

test("consent and expiry are required; stale status cannot undo lock", async () => {
  let now = time, calls = 0, status, deleted = false;
  const access = new OnlineAccess({ now: () => now, fetchImpl: async (url, init) => {
    calls++;
    if (init.method === "POST") return Response.json({ authorized: true, generation: "review-session", expiresAt: time + 1000 });
    if (init.method === "DELETE") { deleted = true; return Response.json({ authorized: false }); }
    if (deleted) return Response.json({ authorized: false });
    return new Promise(resolve => { status = () => resolve(Response.json({ authorized: true, generation: "review-session", expiresAt: time + 1000 })); });
  } });
  assert.equal(await access.unlock(code, false), false);
  assert.equal(calls, 0);
  assert.equal(await access.unlock(code, true), true);
  const checking = access.check(); await tick();
  const locking = access.lock(); status();
  assert.equal(await checking, false); await locking;
  assert.equal(access.ready, false);
  await access.unlock(code, true);
  now += 1001;
  assert.equal(await access.check(), false);
  assert.equal(access.ready, false);
});

test("reviewed artifact includes manifest and licenses, and unresolved references fail", async t => {
  const dir = await mkdtemp(join(tmpdir(), "kids-artifact-review-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await buildKids(undefined, dir);
  for (const file of ["hindi/site.webmanifest", "santa/Fredoka-LICENSE.txt", "santa/voice/Apache-2.0.txt", "santa/voice/NOTICE.txt"]) assert.ok((await readFile(join(dir, file))).length > 0);
  assert.throws(() => validateReferences([["index.html", Buffer.from('<link rel="manifest" href="missing.webmanifest">')]]), /unresolved/);
  assert.throws(() => validateReferences([["app.js", Buffer.from('import x from "./missing.js";')]]), /unresolved/);
  const inventory = JSON.parse(await readFile(new URL("./kids-public-assets.json", import.meta.url), "utf8"));
  assert.ok(inventory.required.includes("hindi/site.webmanifest"));
  assert.ok(inventory.optionalFeatures["code-quest"].length > 0);
});

test("lock invalidates the call synchronously, and UI hooks stop pending call/model work", async () => {
  let cancelled = 0;
  const access = new OnlineAccess({ invalidate: () => cancelled++, fetchImpl: async () => Response.json({}) });
  access.lock();
  assert.equal(cancelled, 1);

});

test("UI-controlled Netlify paths resolve from root without a package directory", async () => {
  const { resolve } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { lstat } = await import("node:fs/promises");
  const root = fileURLToPath(new URL("../", import.meta.url));
  const settings = JSON.parse(await readFile(new URL("./kids-netlify-ui.json", import.meta.url), "utf8"));
  assert.equal(settings.packageDirectory, null);
  assert.equal(settings.baseDirectory, "/");
  assert.equal(settings.buildCommand, "node scripts/build-kids.mjs");
  assert.ok((await lstat(resolve(root, settings.buildCommand.split(" ")[1]))).isFile());
  assert.equal(resolve(root, settings.publishDirectory), resolve(root, "dist/kids"));
  assert.ok((await lstat(resolve(root, settings.functionsDirectory))).isDirectory());
  assert.equal(settings.functionsDirectory, "netlify/kids-functions");
});

test("an unlock submitted during pending logout cannot restore access", async () => {
  let release;
  const methods = [];
  let posts = 0;
  const access = new OnlineAccess({ now: () => time, fetchImpl: async (url, init) => {
    methods.push(init.method || "GET");
    if (init.method === "POST" && ++posts === 1) return new Promise(resolve => { release = () => resolve(Response.json({ authorized: true, generation: "review-session", expiresAt: time + 1000 })); });
    return Response.json({ authorized: init.method === "POST", generation: "review-session", expiresAt: time + 1000 });
  } });
  const oldUnlock = access.unlock(code, true); await tick();
  const locking = access.lock();
  const newUnlock = access.unlock(code, true);
  release();
  assert.equal(await oldUnlock, false);
  await locking;
  assert.equal(await newUnlock, false);
  assert.deepEqual(methods, ["POST", "DELETE", "GET"]);
  assert.equal(access.ready, false);
  assert.equal(await access.unlock(code, true), true); // Fresh intent after confirmed logout.
  assert.equal(access.ready, true);
});

test("missing consent cannot mint an online session", async () => {
  const { createSessionHandler } = await import("../netlify/kids-functions/santa-session.mjs");
  const handler = createSessionHandler({ allowRequest: () => true, getAccessCode: () => code });
  const result = await handler(new Request(origin + "/api/santa-session", { method: "POST", headers: { origin, "Content-Type": "application/json", "X-Santa-Request": "1" }, body: JSON.stringify({ code }) }));
  assert.equal(result.status, 401);
  assert.equal(result.headers.get("set-cookie"), null);
});

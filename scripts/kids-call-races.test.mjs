import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { CallLifecycle } from "../sites/kids/santa/call-lifecycle.js";
import { OnlineAccess } from "../sites/kids/santa/access.js";
import { Dialogue } from "../sites/kids/santa/dialogue.js";
import { processTurn } from "../sites/kids/santa/turn.js";
import { cleanName, validName } from "../sites/kids/santa/conversation.js";
import { buildKids, assertNoRootConfig } from "./build-kids.mjs";
import { createSessionHandler, config as unlockConfig } from "../netlify/kids-functions/santa-session.mjs";
import { createStatusHandler, config as statusConfig } from "../netlify/kids-functions/santa-status.mjs";
import lock, { config as lockConfig } from "../netlify/kids-functions/santa-lock.mjs";
import { createSantaHandler } from "../netlify/kids-functions/santa.mjs";
import { createSession } from "../netlify/kids-lib/security.mjs";

globalThis.fetch = async () => { throw new Error("No live calls in behavioral tests"); };
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
function clock() {
  let now = 10000, next = 0;
  const jobs = new Map();
  return { now: () => now, setTimer(fn, ms) { const id = ++next; jobs.set(id, { fn, at: now + ms, ms }); return id; }, clearTimer(id) { jobs.delete(id); },
    advance(ms) { const until = now + ms; while (true) { const job = [...jobs].filter(([, v]) => v.at <= until).sort((a, b) => a[1].at - b[1].at)[0]; if (!job) break; jobs.delete(job[0]); now = job[1].at; job[1].fn(); } now = until; },
    count(ms) { return [...jobs.values()].filter(v => v.ms === ms).length; } };
}
function response(generation = "generation-A", expiresAt = 1810000) { return Response.json({ authorized: true, generation, expiresAt }); }

async function appHarness() {
  const time = clock(), nodes = new Map(), speech = [], counters = { inference: 0, microphone: 0, status: 0, locks: 0 };
  let statusResult = () => response(), model;
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, { id, hidden: false, open: false, value: "", checked: false, textContent: "", dataset: {}, style: { setProperty() {} },
      classList: { remove() {}, toggle() {} }, setAttribute() {}, replaceChildren() {}, append() {}, focus() {}, select() {},
      querySelector(selector) { return node(id + "/" + selector); }, showModal() { this.open = true; }, close() { this.open = false; this.onclose?.(); } });
    return nodes.get(id);
  }
  class Model {
    constructor() { model = this; this.mode = "remote"; this.ready = true; this.canDownload = true; this.revision = 0; }
    init() {} cancel() { this.revision++; this.onlineConsent = false; this.onlineGeneration = ""; } clear() {} prepare() {}
    start(kind) { this.mode = kind; } disable() { this.mode = "remote"; }
    async respond() { counters.inference++; return "Snowflakes sparkle beside my sleigh!"; }
  }
  class Access extends OnlineAccess {
    constructor(options) { super({ ...options, ...time, timeoutMs: 40, fetchImpl: async (path) => {
      if (path === "/api/santa-session") return response();
      if (path === "/api/santa-lock") { counters.locks++; return Response.json({ authorized: false }); }
      if (path === "/api/santa-status") { counters.status++; return statusResult(); }
      throw new Error("Unexpected route");
    } }); }
  }
  class Calls extends CallLifecycle { constructor(options) { super({ ...options, ...time }); } }
  const source = (await readFile(new URL("../sites/kids/santa/santa.js", import.meta.url), "utf8")).replace(/^import[^\n]+\n/gm, "");
  const window = { speechSynthesis: { addEventListener() {} }, addEventListener() {}, scrollTo() {} };
  const document = { hidden: false, getElementById: node, querySelectorAll: () => [node("cancel"), node("end")], createElement: () => node("created"), createElementNS: () => node("created-svg"), addEventListener() {} };
  const vm = {
    LocalModel: Model, OnlineAccess: Access, CallLifecycle: Calls, processTurn, Dialogue, cleanName, validName,
    document, window, localStorage: { getItem: () => "", setItem() {}, removeItem() {} }, Option: class {},
    AbortController, setTimeout: time.setTimer, clearTimeout: time.clearTimer,
    prepareListening() {}, listen(signal, status) { counters.microphone++; status("listening"); return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })); },
    audio: { voices: () => [], selectVoice() {}, prepareVoice() {}, chime() {}, stopChimes() {}, hush() {}, mute() {}, speak(text, done) { if (done) speech.push({ text, done }); } },
  };
  runInNewContext(source + '\nglobalThis.app = { access, calls, send, call: () => call };', vm);
  return { time, node, speech, counters, model: () => model, setStatus(fn) { statusResult = fn; }, window, document, app: vm.app };
}
const harness = appHarness;

test("single-flight dial claims before authorization, and cancel defeats stale ring callbacks", async () => {
  const time = clock();
  let authorize, starts = 0, microphone = 0;
  const calls = new CallLifecycle({ ...time });
  const args = { mode: "remote", authorize: () => new Promise(resolve => { authorize = resolve; }), start: () => { starts++; microphone++; } };
  const pending = calls.dial(args);
  assert.ok(calls.pending);
  assert.equal(await calls.dial(args), false);
  calls.cancel(); authorize(true); await pending; time.advance(3000);
  assert.equal(starts, 0); assert.equal(microphone, 0);
  let stale;
  const other = new CallLifecycle({ setTimer: fn => { stale = fn; return 1; }, clearTimer() {} });
  await other.dial({ mode: "native", authorize: async () => true, start: () => starts++ });
  other.cancel(); stale(); assert.equal(starts, 0);
});

test("actual UI double dial and cancel cannot start inference or microphone", async () => {
  const h = await harness();
  // Unlock through the real form handler, with synthetic code and explicit consent.
  h.node("access-code").value = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz";
  h.node("online-consent").checked = true;
  await h.node("access-form").onsubmit({ preventDefault() {} });
  let finish;
  h.setStatus(() => new Promise(resolve => { finish = () => resolve(response()); }));
  const first = h.node("dial").onclick(), second = h.node("dial").onclick();
  await flush();
  assert.equal(h.counters.status, 1);
  h.node("cancel").onclick();
  finish(); await first; await second; await flush(); h.time.advance(5000); await flush();
  assert.equal(h.counters.inference, 0); assert.equal(h.counters.microphone, 0);
});

test("actual UI pending ring is invalidated by lock or a local-mode change", async () => {
  for (const action of ["lock-online", "enable-ai"]) {
    const h = await harness();
    h.node("access-code").value = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz"; h.node("online-consent").checked = true;
    await h.node("access-form").onsubmit({ preventDefault() {} });
    await h.node("dial").onclick();
    assert.equal(h.time.count(2350), 1);
    await h.node(action).onclick(); await flush(); h.time.advance(3000); await flush();
    assert.equal(h.counters.inference, 0); assert.equal(h.counters.microphone, 0);
    assert.equal(h.node("online-consent").checked, false);
  }
});

test("distress bypasses offline/429 authorization and ends the real UI call even if TTS errors", async () => {
  const h = await harness();
  h.node("access-code").value = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz"; h.node("online-consent").checked = true;
  await h.node("access-form").onsubmit({ preventDefault() {} });
  await h.node("dial").onclick(); h.time.advance(2350); await flush();
  assert.equal(h.counters.inference, 1);
  const before = { ...h.counters };
  h.setStatus(() => Response.json({ error: "Busy" }, { status: 429 }));
  await h.app.send("I am scared");
  assert.equal(h.counters.status, before.status);
  assert.equal(h.counters.inference, before.inference);
  assert.match(h.speech.at(-1).text, /grown-up/);
  h.speech.at(-1).done("unavailable");
  h.time.advance(1000); await flush();
  assert.equal(h.app.call(), null);
  assert.equal(h.counters.microphone, before.microphone);
  assert.match(h.node("farewell").textContent, /grown-up/);
});

test("stalled status is aborted and never queues logout; logout failure is retriable", async () => {
  const time = clock(), paths = []; let deleted = 0, fail = false;
  const access = new OnlineAccess({ ...time, timeoutMs: 40, fetchImpl: async (path) => {
    paths.push(path);
    if (path === "/api/santa-session") return response();
    if (path === "/api/santa-status") return new Promise(() => {});
    deleted++; return Response.json({}, { status: fail ? 503 : 200 });
  } });
  await access.unlock("synthetic", true);
  const checking = access.check(); await flush();
  const locking = access.lock(); await flush();
  assert.equal(deleted, 1); assert.equal(await locking, true); assert.equal(await checking, false);
  assert.equal(access.ready, false);
  fail = true; assert.equal(await access.lock(), false); assert.equal(access.lockConfirmed, false);
  fail = false; assert.equal(await access.lock(), true); assert.equal(access.lockConfirmed, true);
  assert.ok(paths.includes("/api/santa-lock"));
});

test("cookie mutation deadlines release logout after a stalled unlock", async () => {
  const time = clock(); let deletes = 0;
  const access = new OnlineAccess({ ...time, timeoutMs: 40, fetchImpl: async path => path === "/api/santa-session" ? new Promise(() => {}) : (deletes++, Response.json({})) });
  const unlocking = access.unlock("synthetic", true); await flush();
  const locking = access.lock(); await flush(); assert.equal(deletes, 0);
  time.advance(40); await flush();
  assert.equal(await unlocking, false); assert.equal(await locking, true); assert.equal(deletes, 1);
});

test("session generations cannot be adopted across tabs, and notifications cancel active access", async () => {
  const time = clock(); let generation = "A", invalidations = 0;
  const access = new OnlineAccess({ ...time, invalidate: () => invalidations++, fetchImpl: async () => response(generation) });
  assert.equal(await access.unlock("synthetic", true), true);
  generation = "B";
  assert.equal(await access.check(), false); assert.equal(access.consented, false);
  assert.equal(await access.unlock("synthetic", true), true);
  access.receive({ kind: "santa-session-changed", action: "lock" });
  assert.equal(access.ready, false); assert.ok(invalidations >= 3);
  await access.unlock("synthetic", true); time.advance(1800000); assert.equal(access.consented, false);
});

test("server rejects a cookie replacement between status and inference", async () => {
  const code = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz", origin = "https://kids.melo.ink";
  const old = createSession(new Request(origin), code), replacement = createSession(new Request(origin), code);
  let keys = 0;
  const handler = createSantaHandler({ allowRequest: () => true, getAccessCode: () => code, getApiKey: () => { keys++; return "synthetic"; } });
  const req = new Request(origin + "/api/santa", { method: "POST", headers: { origin, "Content-Type": "application/json", "X-Santa-Request": "1", "X-Santa-Generation": old.generation, cookie: replacement.cookie.split(";")[0] }, body: JSON.stringify({ history: [{ role: "user", content: "Hello" }] }) });
  assert.equal((await handler(req)).status, 401); assert.equal(keys, 0);
});

test("unlock exhaustion and status throttling do not share the logout budget", async () => {
  const code = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz", origin = "https://kids.melo.ink";
  const handler = createSessionHandler({ allowRequest: () => true, getAccessCode: () => code, limit: () => false });
  const req = method => new Request(origin + "/api/santa-session", { method, headers: { origin, "Content-Type": "application/json", "X-Santa-Request": "1" }, ...(method === "POST" ? { body: JSON.stringify({ code, consent: true }) } : {}) });
  assert.equal((await handler(req("POST"))).status, 429);
  assert.equal((await lock(req("DELETE"))).status, 200);
  assert.equal(unlockConfig.rateLimit.windowLimit, 5);
  assert.equal(statusConfig.rateLimit.windowLimit, 60);
  assert.equal(lockConfig.rateLimit, undefined);
});

test("reviewed generated headers survive ignored TOML and root config is rejected", async t => {
  const dir = await mkdtemp(join(tmpdir(), "kids-ui-build-")); t.after(() => rm(dir, { recursive: true, force: true }));
  await buildKids(undefined, join(dir, "public"));
  const headers = await readFile(join(dir, "public/_headers"), "utf8");
  assert.equal(headers, await readFile(new URL("../sites/kids/_headers", import.meta.url), "utf8"));
  for (const field of ["X-Content-Type-Options: nosniff", "Permissions-Policy: camera=(), geolocation=(), payment=()", "/santa/*", "frame-ancestors 'none'", "Referrer-Policy: no-referrer"]) assert.ok(headers.includes(field));
  await writeFile(join(dir, "netlify.toml"), '[build]\npublish="."\n');
  await assert.rejects(assertNoRootConfig(dir), /Root Netlify/);
});

test("actual UI stale speech callback after Cancel cannot reopen the microphone", async () => {
  const h = await harness();
  h.node("access-code").value = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz"; h.node("online-consent").checked = true;
  await h.node("access-form").onsubmit({ preventDefault() {} });
  await h.node("dial").onclick(); h.time.advance(2350); await flush();
  assert.equal(h.counters.inference, 1);
  const staleSpeech = h.speech.at(-1);
  h.node("end").onclick(); staleSpeech.done(); h.time.advance(1000); await flush();
  assert.equal(h.counters.microphone, 0); assert.equal(h.app.call(), null);
});

test("actual UI clears consent and active work on expiry and cross-tab replacement", async () => {
  for (const invalidate of [h => h.time.advance(1800000), h => h.app.access.receive({ kind: "santa-session-changed", action: "unlock", generation: "another-generation" }), h => h.app.access.receive({ kind: "santa-session-changed", action: "lock" })]) {
    const h = await harness();
    h.node("access-code").value = "offline-only-access-code-abcdefghijklmnopqrstuvwxyz"; h.node("online-consent").checked = true;
    await h.node("access-form").onsubmit({ preventDefault() {} });
    h.node("online-consent").checked = true;
    await h.node("dial").onclick();
    invalidate(h); await flush(); h.time.advance(3000); await flush();
    assert.equal(h.node("online-consent").checked, false);
    assert.equal(h.app.access.ready, false);
    assert.equal(h.counters.inference, 0); assert.equal(h.counters.microphone, 0);
  }
});

test("a branch without the UI build entrypoint fails instead of falling back to source publishing", async t => {
  const { spawnSync } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "kids-old-branch-")); t.after(() => rm(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [join(dir, "scripts/build-kids.mjs")], { cwd: dir, encoding: "utf8" });
  assert.notEqual(result.status, 0);
});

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

async function appHarness(config = {}) {
  const firstPlayback = Promise.withResolvers();
  const time = config.time || clock(), saved = config.saved || new Map(), nodes = new Map(), speech = [], counters = { inference: 0, microphone: 0, status: 0, locks: 0, speech: 0, prepare: 0, chimes: 0 };
  let statusResult = () => response(), model, locked = false;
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
    constructor(options) { super({ ...options, ...time, timeoutMs: 40, fetchImpl: async (path, init) => {
      if (config.fetchImpl) return config.fetchImpl(path, init);
      if (path === "/api/santa-session") { locked = false; return response(); }
      if (path === "/api/santa-lock") { counters.locks++; locked = true; return Response.json({ authorized: false }); }
      if (path === "/api/santa-status") { counters.status++; return locked ? Response.json({ authorized: false }) : statusResult(); }
      throw new Error("Unexpected route");
    } }); }
  }
  class Calls extends CallLifecycle { constructor(options) { super({ ...options, ...time }); } }
  const source = (await readFile(new URL("../sites/kids/santa/santa.js", import.meta.url), "utf8")).replace(/^import[^\n]+\n/gm, "");
  const window = { navigator: { locks: { request: (...args) => config.lockRequest ? config.lockRequest(...args) : args.at(-1)() } }, speechSynthesis: { addEventListener() {} }, addEventListener() {}, scrollTo() {} };
  const document = { hidden: false, getElementById: node, querySelectorAll: () => [node("cancel"), node("end")], createElement: () => node("created"), createElementNS: () => node("created-svg"), addEventListener(name, callback) { this[name] = callback; } };
  const vm = {
    LocalModel: Model, OnlineAccess: Access, CallLifecycle: Calls, processTurn, Dialogue, cleanName, validName,
    document, window, localStorage: { getItem: key => saved.get(key) || "", setItem: (key, value) => { if (config.failWrite?.(key, value)) throw new Error("storage write blocked"); saved.set(key, value); }, removeItem: key => saved.delete(key) }, Option: class {},
    AbortController, setTimeout: time.setTimer, clearTimeout: time.clearTimer,
    prepareListening() {}, listen(signal, status) { counters.microphone++; status("listening"); return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })); },
    audio: {
      voices: () => [], selectVoice() {}, prepareVoice() { counters.prepare++; }, chime() { counters.chimes++; }, stopChimes() {}, hush() {}, mute() {},
      speak(text, done) {
        counters.speech++;
        if (!done) return;
        const playback = { text, done };
        speech.push(playback);
        firstPlayback.resolve(playback);
      },
    },
  };
  runInNewContext(source + '\nglobalThis.app = { access, calls, send, call: () => call };', vm);
  return { time, node, speech, firstPlayback: firstPlayback.promise, counters, model: () => model, setStatus(fn) { statusResult = fn; }, window, document, app: vm.app };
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
    if (path === "/api/santa-status") return deleted ? Response.json({ authorized: false }) : new Promise(() => {});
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
  const access = new OnlineAccess({ ...time, timeoutMs: 40, fetchImpl: async path => path === "/api/santa-session" ? new Promise(() => {}) : path === "/api/santa-status" ? Response.json({ authorized: false }) : (deletes++, Response.json({})) });
  const unlocking = access.unlock("synthetic", true); await flush();
  const locking = access.lock(); await flush(); assert.equal(deletes, 0);
  time.advance(40); await flush();
  assert.equal(await unlocking, false); assert.equal(await locking, false); assert.equal(access.lockConfirmed, false); assert.equal(deletes, 1);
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
  await h.node("dial").onclick(); h.time.advance(2350);
  const staleSpeech = await h.firstPlayback;
  assert.equal(h.counters.inference, 1);
  assert.equal(h.app.call()?.controller.signal.aborted, false);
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

// A shared cookie jar and origin-wide mutex model the browser applying Set-Cookie
// before fetch resolves; a per-tab promise queue cannot pass this regression.
test("cross-tab delayed unlock cannot restore the shared cookie after confirmed logout", async () => {
  const time = clock(); let cookie = false, finishUnlock, queue = Promise.resolve();
  const withCookieLock = task => { const next = queue.catch(() => {}).then(task); queue = next.catch(() => {}); return next; };
  let a, b, barrier = { epoch: "initial", phase: "locked" };
  const coordination = { read: () => barrier, write: value => { barrier = value; } };
  const fetchImpl = async path => {
    if (path === "/api/santa-session") return new Promise(resolve => { finishUnlock = () => { cookie = true; resolve(response()); }; });
    if (path === "/api/santa-lock") { cookie = false; return Response.json({ authorized: false }); }
    return Response.json({ authorized: cookie });
  };
  a = new OnlineAccess({ ...time, coordination, withCookieLock, fetchImpl, notify: m => b.receive(m) });
  b = new OnlineAccess({ ...time, coordination, withCookieLock, fetchImpl, notify: m => a.receive(m) });
  const unlocking = b.unlock("synthetic", true); await flush();
  const locking = a.lock(); await flush();
  assert.equal(a.lockConfirmed, false); // cannot claim success ahead of B's cookie response
  finishUnlock();
  assert.equal(await unlocking, false); assert.equal(await locking, true);
  assert.equal(cookie, false); assert.equal(a.lockConfirmed, true); assert.equal(b.ready, false);
  a.receive({ kind: "santa-session-changed", action: "unlock", generation: "later" });
  assert.equal(a.lockConfirmed, false);
});

async function unlockedHarness() {
  const h = await harness(); h.node("access-code").value = "synthetic-access"; h.node("online-consent").checked = true;
  await h.node("access-form").onsubmit({ preventDefault() {} }); return h;
}
test("hide/restore while ringing recovers dialer without stranded timers", async () => {
  const h = await unlockedHarness(); await h.node("dial").onclick();
  h.document.hidden = true; h.document.visibilitychange();
  h.document.hidden = false; h.document.visibilitychange();
  h.time.advance(5000); await flush();
  assert.equal(h.app.calls.pending, null); assert.equal(h.app.call(), null);
  assert.equal(h.node("dialer").hidden, false); assert.equal(h.counters.inference, 0);
});
test("hide during waiting authorization aborts transcript and recovers UI", async () => {
  const h = await unlockedHarness(); await h.node("dial").onclick(); h.time.advance(2350); await flush();
  let finish; h.setStatus(() => new Promise(resolve => { finish = () => resolve(response()); }));
  const before = h.counters.inference, sending = h.app.send("I like snow"); await flush();
  h.document.hidden = true; h.document.visibilitychange(); finish(); await sending;
  h.document.hidden = false; h.document.visibilitychange();
  assert.equal(h.counters.inference, before); assert.equal(h.app.call(), null); assert.equal(h.node("dialer").hidden, false);
});
test("hide during inference invalidates late completion and avoids stuck thinking", async () => {
  const h = await unlockedHarness(); await h.node("dial").onclick(); h.time.advance(2350); await flush();
  let finish; h.model().respond = () => new Promise(resolve => { finish = resolve; });
  const sending = h.app.send("More snow please"); await flush();
  h.document.hidden = true; h.document.visibilitychange(); finish("Late reply"); await sending;
  h.document.hidden = false; h.document.visibilitychange();
  assert.equal(h.app.call(), null); assert.equal(h.node("dialer").hidden, false);
  assert.ok(!h.speech.some(item => item.text === "Late reply"));
});
test("expiry during distress playback retains terminal guidance and never restarts mic", async () => {
  const h = await unlockedHarness(); await h.node("dial").onclick(); h.time.advance(2350); await flush();
  await h.app.send("I am scared"); const speech = h.speech.at(-1), before = { ...h.counters };
  h.time.advance(1800000); speech.done(); await flush();
  assert.equal(h.app.call(), null); assert.equal(h.node("online-consent").checked, false);
  assert.equal(h.node("farewell").textContent, speech.text); assert.match(speech.text, /grown-up/);
  assert.equal(h.node("goodbye").hidden, false); assert.equal(h.counters.microphone, before.microphone);
  assert.equal(h.counters.inference, before.inference);
});

test("a timed-out cookie write keeps logout unconfirmed across tabs despite a successful deletion", async () => {
  const time = clock(); let uncertain = false, release, cookie = false, queue = Promise.resolve();
  const withCookieLock = task => { const result = queue.catch(() => {}).then(task); queue = result.catch(() => {}); return result; };
  let barrier = { epoch: "initial", phase: "locked" };
  const coordination = { read: () => barrier, write: value => { barrier = value; } };
  const options = { ...time, coordination, timeoutMs: 40, withCookieLock, markUncertain: () => { uncertain = true; }, isUncertain: () => uncertain, fetchImpl: async path => {
    if (path === "/api/santa-session") return new Promise(resolve => { release = () => { cookie = true; resolve(response()); }; });
    if (path === "/api/santa-lock") { cookie = false; return Response.json({ authorized: false }); }
    return Response.json({ authorized: cookie });
  } };
  const a = new OnlineAccess(options), b = new OnlineAccess(options);
  const unlocking = b.unlock("synthetic", true); await flush(); time.advance(40); await flush();
  assert.equal(await unlocking, false); assert.equal(uncertain, true);
  assert.equal(await a.lock(), false); assert.equal(cookie, false); assert.equal(a.lockConfirmed, false);
  release(); await flush(); // Deliberately model a network stack that ignores abort.
  assert.equal(cookie, true); assert.equal(a.lockConfirmed, false);
  assert.equal(await a.unlock("synthetic", true), false);
});
test("online unlock without tab coordination fails closed before a cookie request", async () => {
  let calls = 0;
  const access = new OnlineAccess({ withCookieLock: () => Promise.reject(new Error("unsupported")), fetchImpl: async () => { calls++; return response(); } });
  await assert.rejects(access.unlock("synthetic", true), /unsupported/);
  assert.equal(calls, 0); assert.equal(access.ready, false);
});

test("background recovery never starts speech, voice preparation, chimes or microphone work", async () => {
  for (const stage of ["ringing", "authorization", "inference", "distress"]) {
    const h = await unlockedHarness(); await h.node("dial").onclick();
    let pending, finish;
    if (stage !== "ringing") { h.time.advance(2350); await flush(); }
    if (stage === "authorization") {
      h.setStatus(() => new Promise(resolve => { finish = () => resolve(response()); }));
      pending = h.app.send("I like snow"); await flush();
    }
    if (stage === "inference") {
      h.model().respond = () => new Promise(resolve => { finish = () => resolve("Late snow"); });
      pending = h.app.send("I like snow"); await flush();
    }
    if (stage === "distress") await h.app.send("I am scared");
    const before = { ...h.counters };
    h.document.hidden = true; h.document.visibilitychange();
    finish?.(); await pending; h.time.advance(5000); await flush();
    for (const key of ["speech", "prepare", "chimes", "microphone"]) assert.equal(h.counters[key], before[key], stage + ": " + key);
    h.document.hidden = false; h.document.visibilitychange(); await flush();
    assert.equal(h.counters.microphone, before.microphone); assert.equal(h.counters.speech, before.speech);
  }
});

test("queued unlocks cannot run after logout with absent or delayed notifications", async () => {
  for (const notifications of ["absent", "delayed"]) {
    const time = clock(), events = [], messages = []; let state = { epoch: "initial", phase: "locked" }, queue = Promise.resolve(), cookie = false, release;
    const coordination = { read: () => state, write: value => { state = value; } };
    const withCookieLock = task => { const next = queue.catch(() => {}).then(task); queue = next.catch(() => {}); return next; };
    let posts = 0, a, b;
    const fetchImpl = async path => {
      if (path === "/api/santa-session") {
        events.push("POST"); posts++;
        if (posts === 1) return new Promise(resolve => { release = () => { cookie = true; resolve(response()); }; });
        cookie = true; return response("replacement");
      }
      if (path === "/api/santa-lock") { events.push("DELETE"); cookie = false; return Response.json({ authorized: false }); }
      events.push("GET"); return Response.json({ authorized: cookie });
    };
    const notify = target => message => { if (notifications === "delayed") messages.push(() => target().receive(message)); };
    a = new OnlineAccess({ ...time, coordination, withCookieLock, fetchImpl, notify: notify(() => b) });
    b = new OnlineAccess({ ...time, coordination, withCookieLock, fetchImpl, notify: notify(() => a) });
    const first = a.unlock("synthetic", true); await flush();
    const queued = b.unlock("synthetic", true); await flush();
    const second = b.unlock("synthetic", true); await flush();
    const locking = a.lock(); await flush(); release();
    assert.equal(await first, false); assert.equal(await queued, false); assert.equal(await second, false);
    assert.equal(await locking, true); assert.equal(cookie, false); assert.equal(a.lockConfirmed, true);
    assert.deepEqual(events, ["POST", "DELETE", "GET"]);
    for (const deliver of messages) deliver();
    assert.equal(cookie, false); assert.equal(b.ready, false);
    assert.equal(await b.unlock("fresh explicit intent", true), true);
    assert.equal(cookie, true); assert.equal(a.lockConfirmed, false, "shared state invalidates stale confirmation without notification");
  }
});
test("missing, corrupt or unwritable shared coordination fails online unlock closed", async () => {
  for (const coordination of [
    { read() { throw Error("blocked"); }, write() {} },
    { read: () => ({ epoch: 123, phase: "locked" }), write() {} },
    { read: () => ({ epoch: "initial", phase: "locked" }), write() { throw Error("blocked"); } },
  ]) {
    let calls = 0; const access = new OnlineAccess({ coordination, fetchImpl: async () => { calls++; return response(); } });
    assert.equal(await access.unlock("synthetic", true), false); assert.equal(calls, 0); assert.equal(access.ready, false);
    assert.equal(access.lockConfirmed, false);
  }
});

test("a rejected unlock releases its barrier so a fresh explicit retry can succeed", async () => {
  const time = clock(); let attempts = 0;
  const access = new OnlineAccess({ ...time, fetchImpl: async () => ++attempts === 1 ? Response.json({ error: "denied" }, { status: 401 }) : response() });
  assert.equal(await access.unlock("wrong synthetic", true), false);
  assert.equal(access.ready, false); assert.equal(access.lockConfirmed, false);
  assert.equal(await access.unlock("fresh synthetic", true), true); assert.equal(access.ready, true);
});

test("unlock requires persistent pending-marker writes even when reads and barrier writes work", async () => {
  for (const failWrite of [() => true, key => key === "melo.santa.cookie-pending"]) {
    let posts = 0, deletes = 0;
    const h = await harness({ failWrite, fetchImpl: async path => {
      if (path === "/api/santa-session") { posts++; return response(); }
      if (path === "/api/santa-lock") { deletes++; return Response.json({ authorized: false }); }
      return Response.json({ authorized: false });
    } });
    assert.equal(await h.app.access.unlock("synthetic", true), false);
    assert.equal(posts, 0);
    assert.equal(await h.app.access.lock(), false); assert.equal(deletes, 1);
    assert.equal(h.app.access.lockConfirmed, false);
  }
});
test("persistent pending mutation blocks false logout confirmation without notifications or warning writes", async () => {
  const time = clock(), saved = new Map(); let cookie = false, release;
  const fetchImpl = async path => {
    if (path === "/api/santa-session") return new Promise(resolve => { release = () => { cookie = true; resolve(response()); }; });
    if (path === "/api/santa-lock") { cookie = false; return Response.json({ authorized: false }); }
    return Response.json({ authorized: cookie });
  };
  const config = { time, saved, fetchImpl, failWrite: key => key === "melo.santa.cookie-uncertain" };
  const a = await harness(config), b = await harness(config); // no BroadcastChannel
  const unlocking = b.app.access.unlock("synthetic", true); await flush();
  assert.ok(saved.get("melo.santa.cookie-pending"));
  time.advance(40); await flush(); assert.equal(await unlocking, false);
  assert.equal(await a.app.access.lock(), false); assert.equal(a.app.access.lockConfirmed, false);
  release(); await flush(); assert.equal(cookie, true);
  assert.equal(a.app.access.lockConfirmed, false);
  const fresh = await harness(config); assert.equal(await fresh.app.access.unlock("synthetic", true), false);
});
test("permanently pending Web Lock acquisition returns honest logout and attempts deletion", async () => {
  let late, lockSignal, deletes = 0;
  const h = await harness({ lockRequest: (...args) => { late = args.at(-1); lockSignal = args[1].signal; return new Promise(() => {}); }, fetchImpl: async path => {
    if (path === "/api/santa-lock") { deletes++; return Response.json({ authorized: false }); }
    throw new Error("Unexpected request");
  } });
  let completed = false;
  const locking = h.node("lock-online").onclick().then(() => { completed = true; }); await flush();
  h.time.advance(40); await flush(); await flush(); assert.equal(completed, true); await locking;
  assert.equal(deletes, 1); assert.equal(h.app.access.lockConfirmed, false); assert.equal(lockSignal.aborted, true);
  assert.match(h.node("access-notice").textContent, /unconfirmed|cannot be confirmed/);
  await assert.rejects(async () => late()); // a late grant cannot execute another DELETE
  assert.equal(deletes, 1);
});
test("manual Lock during distress playback retains terminal guidance", async () => {
  const h = await unlockedHarness(); await h.node("dial").onclick(); h.time.advance(2350); await flush();
  await h.app.send("I am scared"); const speech = h.speech.at(-1), before = { ...h.counters };
  await h.node("lock-online").onclick(); speech.done(); h.time.advance(5000); await flush();
  assert.equal(h.node("farewell").textContent, speech.text); assert.match(speech.text, /grown-up/);
  assert.equal(h.node("goodbye").hidden, false); assert.equal(h.app.call(), null);
  assert.equal(h.counters.microphone, before.microphone); assert.equal(h.counters.inference, before.inference);
});

test("either partial logout-record write blocks unlock submitted during logout without notifications", async () => {
  for (const failed of ["intent", "barrier"]) {
    const saved = new Map(), time = clock(); let queue = Promise.resolve(), release, posts = 0;
    const lockRequest = (...args) => { const result = queue.catch(() => {}).then(args.at(-1)); queue = result.catch(() => {}); return result; };
    const failWrite = (key, value) => key === "melo.santa.cookie-uncertain" ||
      (failed === "intent" && key === "melo.santa.logout-intent") ||
      (failed === "barrier" && key === "melo.santa.cookie-barrier" && JSON.parse(value).phase === "locking");
    const fetchImpl = async path => {
      if (path === "/api/santa-lock") return new Promise(resolve => { release = () => resolve(Response.json({ authorized: false })); });
      if (path === "/api/santa-session") { posts++; return response(); }
      return Response.json({ authorized: false });
    };
    const config = { saved, time, lockRequest, failWrite, fetchImpl };
    const a = await harness(config), b = await harness(config);
    const locking = a.app.access.lock(); await flush();
    const unlocking = b.app.access.unlock("synthetic", true); await flush(); release();
    assert.equal(await locking, false, failed); assert.equal(a.app.access.lockConfirmed, false);
    assert.equal(await unlocking, false, failed); assert.equal(posts, 0, failed);
  }
});

test("queued unlock acquisition times out and ignores a late grant without sending credentials", async () => {
  const time = clock(); let late, calls = 0;
  const access = new OnlineAccess({ ...time, timeoutMs: 40, withCookieLock: task => { late = task; return new Promise(() => {}); }, fetchImpl: async () => { calls++; return response(); } });
  const unlocking = access.unlock("synthetic", true); const rejected = assert.rejects(unlocking, /coordination timed out/);
  await flush(); time.advance(40); await flush(); await rejected;
  await assert.rejects(async () => late()); assert.equal(calls, 0); assert.equal(access.ready, false);
});
test("silently discarded pending-marker writes cannot permit an unlock", async () => {
  let state = { epoch: "initial", phase: "locked" }, calls = 0;
  const coordination = { read: () => state, write: value => { state = value; }, readPending: () => "", writePending() {} };
  const access = new OnlineAccess({ coordination, fetchImpl: async () => { calls++; return response(); } });
  assert.equal(await access.unlock("synthetic", true), false); assert.equal(calls, 0); assert.equal(access.ready, false);
});

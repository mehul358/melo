import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { authenticate, cookie, createSession, createLimiter, readJSON, sessionCookie } from "../netlify/kids-lib/security.mjs";
import { createSantaHandler as makeSantaHandler } from "../netlify/kids-functions/santa.mjs";
import { createStatusHandler } from "../netlify/kids-functions/santa-status.mjs";
import lock from "../netlify/kids-functions/santa-lock.mjs";
import { createSessionHandler as makeSessionHandler } from "../netlify/kids-functions/santa-session.mjs";
import { buildKids, unsafePublicText } from "./build-kids.mjs";
import { publicPath } from "./serve-kids.mjs";

globalThis.fetch = async () => { throw new Error("Live network forbidden in offline security tests"); };
const createSantaHandler = options => makeSantaHandler({ allowRequest: () => true, ...options });
const createSessionHandler = options => makeSessionHandler({ allowRequest: () => true, ...options });
const code = "offline-only-high-entropy-access-code-abcdefghijklmnopqrstuvwxyz";
const origin = "https://kids.example";
const clock = Date.UTC(2026, 11, 19);
function request(path = "/api/santa", { method = "POST", body = { history: [{ role: "user", content: "Hello!" }] }, authenticated = true, headers = {}, time = clock } = {}) {
  const url = origin + path;
  const session = createSession(new Request(url), code, time);
  return new Request(url, { method,
    headers: { origin, "Content-Type": "application/json", "X-Santa-Request": "1", ...(authenticated ? { cookie: session.cookie.split(";")[0], "X-Santa-Generation": session.generation } : {}), ...headers },
    ...(["GET", "HEAD"].includes(method) ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
}
const goodReply = () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "Ho ho ho! What shall we imagine?" }] } }] });

test("unauthorized calls, wrong origins and missing CSRF headers cannot reach inference or the provider credential", async () => {
  let calls = 0, keys = 0;
  const handler = createSantaHandler({ getAccessCode: () => code, now: () => clock, getApiKey: () => { keys++; return "fake-provider-key"; }, fetchImpl: async () => { calls++; return goodReply(); } });
  assert.equal((await handler(request(undefined, { authenticated: false }))).status, 401);
  for (const headers of [{ origin: "https://attacker.example" }, { origin: "" }, { "X-Santa-Request": "" }, { "sec-fetch-site": "cross-site" }]) {
    assert.equal((await handler(request(undefined, { headers }))).status, 403);
  }
  assert.equal((await handler(request("/api/santa?key=not-a-secret"))).status, 403);
  assert.equal(keys, 0);
  assert.equal(calls, 0);
});

test("missing access configuration fails closed, even if the provider is configured", async () => {
  const handler = createSantaHandler({ getAccessCode: () => "", getApiKey: () => { throw new Error("Provider key should not be read"); } });
  assert.equal((await handler(request())).status, 503);
});

test("sessions are signed, origin-bound and expire; cookie is host-only, HttpOnly, secure and same-site", () => {
  const req = request();
  const setCookie = sessionCookie(req, code, clock);
  assert.match(setCookie, /^__Host-santa=/);
  for (const flag of ["HttpOnly", "SameSite=Strict", "Secure", "Path=/", "Max-Age=1800"]) assert.ok(setCookie.includes(flag));
  assert.doesNotMatch(setCookie, /Domain=|offline-only/);
  const valid = new Request(origin, { headers: { cookie: setCookie.split(";")[0] } });
  assert.ok(authenticate(valid, code, clock));
  assert.equal(authenticate(valid, code, clock + 1800000), null);
  assert.equal(authenticate(valid, code + "rotated", clock), null);
  assert.equal(authenticate(new Request("https://another.example", { headers: valid.headers }), code, clock), null);
  assert.equal(authenticate(new Request(origin, { headers: { cookie: setCookie.split(";")[0] + "tampered" } }), code, clock), null);
  assert.match(cookie(req), /Max-Age=0/);
});

test("unlock, status and lock use cookies only; access codes never appear in response bodies", async () => {
  const handler = createSessionHandler({ getAccessCode: () => code, now: () => clock });
  const result = await handler(request("/api/santa-session", { body: { code, consent: true }, authenticated: false }), { ip: "test-ip" });
  assert.equal(result.status, 200);
  const data = await result.json();
  assert.equal(data.authorized, true);
  assert.equal(data.expiresAt, clock + 1800000);
  assert.ok(data.generation);
  const headers = { cookie: result.headers.get("set-cookie").split(";")[0] };
  const status = await createStatusHandler({ allowRequest: () => true, getAccessCode: () => code, now: () => clock })(request("/api/santa-status", { method: "GET", headers }));
  assert.deepEqual(await status.json(), data);
  assert.equal((await handler(request("/api/santa-session", { body: { code: "wrong" }, authenticated: false }))).status, 401);
  const locked = await lock(request("/api/santa-lock", { method: "DELETE", headers }));
  assert.match(locked.headers.get("set-cookie"), /Max-Age=0/);
  assert.doesNotMatch(await locked.text(), new RegExp(code));
});

test("brute-force attempts are bounded without trusting forwarded headers", async () => {
  const handler = createSessionHandler({ getAccessCode: () => code, now: () => clock, limit: createLimiter(() => clock) });
  for (let i = 0; i < 5; i++) {
    assert.equal((await handler(request("/api/santa-session", { body: { code: "wrong" }, headers: { "x-forwarded-for": String(i) } }), { ip: "fixed-platform-ip" })).status, 401);
  }
  assert.equal((await handler(request("/api/santa-session", { body: { code, consent: true } }), { ip: "fixed-platform-ip" })).status, 429);
});

test("supplementary generation limits count requests before inference", async () => {
  let calls = 0;
  const handler = createSantaHandler({ getAccessCode: () => code, now: () => clock, limit: createLimiter(() => clock), getApiKey: () => "fake-provider-key", fetchImpl: async () => { calls++; return goodReply(); } });
  for (let i = 0; i < 10; i++) assert.equal((await handler(request())).status, 200);
  const limited = await handler(request());
  assert.equal(limited.status, 429);
  assert.equal(calls, 10);
});

test("session budget cannot be reset by replaying the same cookie", async () => {
  let now = clock, calls = 0;
  const initial = request();
  const headers = { cookie: initial.headers.get("cookie"), "X-Santa-Generation": initial.headers.get("X-Santa-Generation") };
  const handler = createSantaHandler({ getAccessCode: () => code, now: () => now, limit: createLimiter(() => now), getApiKey: () => "fake-provider-key", fetchImpl: async () => { calls++; return goodReply(); } });
  for (let i = 0; i < 20; i++) {
    now += 61000;
    assert.equal((await handler(request(undefined, { headers }))).status, 200);
  }
  assert.equal((await handler(request(undefined, { headers }))).status, 429);
  assert.equal(calls, 20);
});

test("byte limits reject chunked and multibyte bodies before parsing", async () => {
  const body = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('"' + 'é'.repeat(5000) + '"')); controller.close(); } });
  const req = new Request(origin, { method: "POST", headers: { "Content-Type": "application/json" }, body, duplex: "half" });
  await assert.rejects(readJSON(req, 8000), error => error === 413);
});

test("provider failures never echo credentials, headers or exception text", async () => {
  const handler = createSantaHandler({ getAccessCode: () => code, now: () => clock, getApiKey: () => "fake-provider-key", fetchImpl: async () => { throw new Error("fake-provider-key " + code); } });
  const result = await handler(request());
  assert.equal(result.status, 504);
  assert.doesNotMatch(await result.text(), /fake-provider-key|offline-only/);
  assert.equal(result.headers.get("cache-control"), "no-store");
});

test("public build excludes secret/config/log/server/test files and rejects credential-like source without printing it", async t => {
  const dir = await mkdtemp(join(tmpdir(), "santa-safe-build-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const src = join(dir, "src"), out = join(dir, "out");
  await mkdir(join(src, "santa"), { recursive: true });
  await writeFile(join(src, "index.html"), "<h1>Kids</h1>");
  await writeFile(join(src, "santa", "app.js"), "const publicValue = 1;");
  for (const name of [".env", "credentials.json", "request.log", "conversation.json", "transcript.json", "app.test.js"]) {
    await writeFile(join(src, "santa", name), "synthetic sensitive fixture");
  }
  await mkdir(join(src, "functions"));
  await writeFile(join(src, "functions", "server.js"), "server source");
  const inventory = { required: ["index.html", "santa/app.js"], optionalFeatures: {} };
  await buildKids(src, out, inventory);
  assert.deepEqual((await readdir(out)).sort(), ["index.html", "santa"]);
  assert.deepEqual(await readdir(join(out, "santa")), ["app.js"]);
  await writeFile(join(src, "santa", "app.js"), 'const key = "' + "AIza" + "x".repeat(35) + '";');
  await assert.rejects(buildKids(src, out, inventory), error => error.message === "Publish safety check rejected potential credential content.");
  assert.equal(await readFile(join(out, "santa", "app.js"), "utf8"), "const publicValue = 1;");
  assert.ok(unsafePublicText("process.env.GEMINI_API_KEY"));
  await writeFile(join(src, "santa", "app.js"), "safe");
  await symlink(join(src, "santa", ".env"), join(src, "santa", "leak.js"));
  await assert.rejects(buildKids(src, out, { required: [...inventory.required, "santa/leak.js"] }), /symbolic link/);
});

test("local static paths reject dotfiles, traversal and server directories outside public output", () => {
  for (const path of ["/.env", "/santa/.env.local", "/%2e%2e/.env", "/santa/../.env", "/santa/%5c..%5c.env"]) assert.equal(publicPath(path), null);
});

test("server source has no console logging or response forwarding of upstream errors", async () => {
  for (const file of ["../netlify/kids-functions/santa.mjs", "../netlify/kids-functions/santa-session.mjs", "../netlify/kids-lib/security.mjs"]) {
    const source = await readFile(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /console\.|JSON\.stringify\(error|error\.message/);
  }
});

test("preview and branch gates never call credential getters, including spoofed localhost URLs", async () => {
  const { deploymentAllowed } = await import("../netlify/kids-lib/security.mjs");
  for (const context of [{}, { deploy: { context: "deploy-preview" } }, { deploy: { context: "branch-deploy" } }]) {
    let credentials = 0, inference = 0;
    const getter = () => { credentials++; return code; };
    const handler = makeSantaHandler({ getAccessCode: getter, getApiKey: getter, fetchImpl: async () => { inference++; return goodReply(); } });
    const sessions = makeSessionHandler({ getAccessCode: getter });
    for (const req of [request(), new Request("http://localhost:8888/api/santa", { method: "POST" })]) assert.equal((await handler(req, context)).status, 503);
    assert.equal((await sessions(request("/api/santa-session", { body: { code, consent: true } }), context)).status, 503);
    assert.equal(credentials, 0, "503 must not conceal a credential getter call");
    assert.equal(inference, 0);
  }
  const production = { deploy: { context: "production", id: "abc123" }, site: { name: "melo-kids", url: "https://melo-kids.netlify.app" } };
  for (const url of ["https://kids.melo.ink", "https://melo-kids.netlify.app", "https://abc123--melo-kids.netlify.app"]) assert.equal(deploymentAllowed(new Request(url), production), true);
  for (const url of ["https://evil.netlify.app", "https://kids.melo.ink.evil.example", "http://kids.melo.ink", "http://localhost:8888"]) assert.equal(deploymentAllowed(new Request(url), production), false);
  const other = { ...production, site: { name: "melo-tools", url: "https://tools.melo.ink" } };
  for (const host of ["https://tools.melo.ink", "https://melo-tools.netlify.app", "https://kids.melo.ink"]) assert.equal(deploymentAllowed(new Request(host), other), false);
  assert.equal(deploymentAllowed(new Request("https://evil.example"), { ...production, site: { name: "melo-kids", url: "https://evil.example" } }), false);
  assert.equal(deploymentAllowed(new Request("http://localhost:8888")), false);
  assert.equal(deploymentAllowed(new Request("http://localhost:8888"), { localDevelopment: true, ip: "127.0.0.1" }), true);
  assert.equal(deploymentAllowed(new Request("http://localhost:8888"), { localDevelopment: true, ip: "203.0.113.1" }), false);
});

test("concurrent inference with a replayed cookie is blocked in one process", async () => {
  let finish, calls = 0;
  const first = request();
  const handler = createSantaHandler({ getAccessCode: () => code, now: () => clock, getApiKey: () => "fake-provider-key", fetchImpl: () => {
    calls++;
    return new Promise(resolve => { finish = () => resolve(goodReply()); });
  } });
  const pending = handler(first);
  // Wait until bounded request parsing has reached the mocked provider.
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  const second = await handler(request(undefined, { headers: { cookie: first.headers.get("cookie"), "X-Santa-Generation": first.headers.get("X-Santa-Generation") } }));
  assert.equal(second.status, 429);
  assert.equal(calls, 1);
  finish();
  assert.equal((await pending).status, 200);
});

test("Kids config is scoped and the review audit includes changes since the merge base", async () => {
  const { existsSync } = await import("node:fs");
  const root = new URL("../", import.meta.url);
  assert.equal(existsSync(new URL("netlify.toml", root)), false);
  assert.equal(existsSync(new URL("netlify/functions", root)), false);
  const config = await readFile(new URL("sites/kids/netlify.toml", root), "utf8");
  assert.match(config, /base = "\/"/);
  assert.match(config, /command = "node scripts\/build-kids.mjs"/);
  assert.match(config, /publish = "dist\/kids"/);
  assert.match(config, /directory = "netlify\/kids-functions"/);
  const { auditKidsIsolation } = await import("./audit-kids-isolation.mjs");
  const base = "a".repeat(40), calls = [];
  auditKidsIsolation(args => {
    calls.push(args);
    return args[0] === "merge-base" ? base : "sites/kids/santa/index.html\n";
  });
  assert.deepEqual(calls[0], ["merge-base", "HEAD", "origin/main"]);
  assert.equal(calls[1][0], "diff");
  assert.equal(calls[1][1], base);
  assert.throws(() => auditKidsIsolation(args => args[0] === "merge-base" ? base : "sites/travel/index.html\n"), /another deploy target/);
});

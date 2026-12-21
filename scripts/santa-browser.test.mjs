import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, extname } from "node:path";

// Uses an already installed browser only. No package installation, provider,
// credentials, user profile, microphone or real speech is part of this test.
test("installed Chrome runs Santa's native fetch/timer defaults and real form handlers", { timeout: 30000 }, async t => {
  let executable;
  for (const path of ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) {
    try { await access(path); executable = path; break; } catch { /* No install. */ }
  }
  if (!executable && process.env.GITHUB_ACTIONS === "true") assert.fail("Validation requires an installed Chrome or Chromium executable.");
  if (!executable) return t.skip("No installed Chrome/Chromium; native browser bindings remain unverified.");
  const root = resolve(import.meta.dirname, "../sites/kids");
  const inventory = JSON.parse(await readFile(new URL("./kids-public-assets.json", import.meta.url), "utf8"));
  const publicPaths = new Set(inventory.required);
  const profile = await mkdtemp(join(tmpdir(), "melo-offline-browser-"));
  let origin, authorized = false, expiresAt = 0, posts = 0, deletes = 0, browser;
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      // Also acts as a deny-by-default proxy: never forwards external traffic.
      if (url.origin !== origin) { res.writeHead(403).end(); return; }
      if (["/api/santa-session", "/api/santa-status", "/api/santa-lock"].includes(url.pathname)) {
        if (url.pathname === "/api/santa-session" && req.method === "POST") { posts++; authorized = true; expiresAt = Date.now() + 1800000; }
        if (url.pathname === "/api/santa-lock" && req.method === "DELETE") { deletes++; authorized = false; }
        req.resume();
        res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ authorized, generation: "synthetic-browser-generation", expiresAt })); return;
      }
      const path = url.pathname === "/santa/" ? "santa/index.html" : url.pathname.slice(1);
      if (!publicPaths.has(path) || !path.startsWith("santa/")) { res.writeHead(404).end(); return; }
      const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webp": "image/webp" };
      res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream", "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'self' blob:; script-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'" });
      res.end(await readFile(join(root, path)));
    } catch { res.writeHead(500).end(); }
  });
  server.on("connect", (_req, socket) => { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); });
  t.after(async () => {
    if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
      // Allow the browser and its profile writers to shut down together.
      const exited = new Promise(resolve => browser.once("exit", resolve));
      const forceExit = setTimeout(() => browser.kill("SIGKILL"), 3000);
      try {
        browser.kill("SIGTERM");
        await exited;
      } finally {
        clearTimeout(forceExit);
      }
    }
    server.closeAllConnections(); if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 });
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
  // Linux Chrome and Crashpad also write outside --user-data-dir. Give them
  // private writable XDG directories without inheriting the runner environment.
  const browserEnv = { PATH: "/usr/bin:/bin" };
  if (process.platform === "linux") {
    for (const name of ["XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR"]) {
      browserEnv[name] = join(profile, name);
      await mkdir(browserEnv[name], { mode: 0o700 });
    }
    browserEnv.HOME = profile;
  }
  browser = spawn(executable, ["--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--disable-extensions", "--disable-breakpad", "--disable-crash-reporter", "--metrics-recording-only", "--use-mock-keychain", "--password-store=basic", "--remote-debugging-pipe", `--user-data-dir=${profile}`, `--proxy-server=${origin}`, "--proxy-bypass-list=127.0.0.1;localhost", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1", "about:blank"], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], env: browserEnv });
  // Chrome exchanges NUL-delimited CDP messages on inherited descriptors 3/4.
  // This works before profile initialization has written any discovery files.
  const [, , stderr, input, output] = browser.stdio;
  let id = 0, exceptions = 0, buffered = "", startupHint = "";
  const pending = new Map();
  stderr.on("data", bytes => {
    // Only report fixed diagnostic categories. Never forward raw browser logs.
    const line = bytes.toString();
    for (const [pattern, hint] of [
      [/No usable sandbox|Failed to move to new namespace/i, "sandbox initialization"],
      [/error while loading shared libraries/i, "missing system library"],
      [/crashpad_handler.*required/i, "crash reporter initialization"],
      [/remote debugging.*disallowed/i, "browser debugging policy"],
    ]) if (pattern.test(line)) startupHint = hint;
  });
  const failPending = () => {
    for (const item of pending.values()) {
      clearTimeout(item.timer);
      item.reject(new Error("Chrome debugging pipe closed: " + (startupHint || "no startup diagnostic")));
    }
    pending.clear();
  };
  browser.once("error", failPending);
  input.on("error", failPending);
  output.once("end", failPending);
  function receive(message) {
    if (message.method === "Runtime.exceptionThrown") exceptions++;
    if (!message.id) return;
    const item = pending.get(message.id); if (!item) return;
    pending.delete(message.id); clearTimeout(item.timer);
    if (message.error) item.reject(new Error("Browser protocol operation failed.")); else item.resolve(message.result);
  }
  output.setEncoding("utf8").on("data", chunk => {
    buffered += chunk;
    let end;
    while ((end = buffered.indexOf("\0")) >= 0) {
      receive(JSON.parse(buffered.slice(0, end)));
      buffered = buffered.slice(end + 1);
    }
  });
  const command = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const requestId = ++id;
    const timer = setTimeout(() => { pending.delete(requestId); reject(new Error("Browser operation timed out: " + method + " " + startupHint)); }, 12000);
    pending.set(requestId, { resolve, reject, timer });
    input.write(JSON.stringify({ id: requestId, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  });
  const { targetId } = await command("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await command("Target.attachToTarget", { targetId, flatten: true });
  await command("Runtime.enable", {}, sessionId);
  await command("Page.enable", {}, sessionId);
  const navigation = await command("Page.navigate", { url: origin + "/santa/" }, sessionId);
  assert.equal(navigation.errorText, undefined, "Local browser navigation failed: " + (navigation.errorText || ""));
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    assert.equal(!!result.exceptionDetails, false, "Unmodified browser evaluation threw; no exception contents logged.");
    return result.result.value;
  };
  let ready = false;
  for (let i = 0; i < 100; i++) {
    ready = await evaluate('document.readyState === "complete" && typeof document.getElementById("access-form")?.onsubmit === "function"');
    if (ready) break;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  assert.equal(ready, true, "Santa bootstrap did not complete.");
  // No global fetch/timer replacement or injected receiver correction: these
  // imports exercise the candidate exactly as served in a browser realm.
  assert.equal(await evaluate(`(async () => {
    const { OnlineAccess } = await import("/santa/access.js");
    for (const nativeOptions of [{}, { fetchImpl: window.fetch, setTimer: window.setTimeout, clearTimer: window.clearTimeout }]) {
      const access = new OnlineAccess(nativeOptions);
      if (!await access.unlock("synthetic-no-secret", true) || !await access.check() || !await access.lock()) return false;
      if (access.ready || !access.lockConfirmed) return false;
    }
    const stalled = new OnlineAccess({ timeoutMs: 30, fetchImpl: () => new Promise(() => {}) });
    return await stalled.unlock("synthetic-no-secret", true) === false && !!stalled.pendingMutation();
  })()`), true);
  assert.equal(await evaluate(`(async () => {
    const { OnlineAccess } = await import("/santa/access.js");
    let release, entered;
    const acquired = new Promise(resolve => { entered = resolve; });
    const holder = navigator.locks.request("synthetic-held-cookie-lock", () => new Promise(resolve => { release = resolve; entered(); }));
    await acquired;
    try {
      const access = new OnlineAccess({ timeoutMs: 30, withCookieLock: (task, signal) => navigator.locks.request("synthetic-held-cookie-lock", { signal }, task) });
      let rejected = false;
      try { await access.unlock("synthetic-no-secret", true); } catch { rejected = true; }
      return rejected && await access.lock() === false && !access.lockConfirmed;
    } finally { release(); await holder; }
  })()`), true);
  assert.equal(await evaluate(`(async () => {
    const { CallLifecycle } = await import("/santa/call-lifecycle.js");
    let starts = 0, complete;
    const done = new Promise(resolve => { complete = resolve; });
    const calls = new CallLifecycle();
    await calls.dial({ mode: "native", authorize: async () => true, start: () => { starts++; } }); calls.cancel();
    await calls.dial({ mode: "native", authorize: async () => true, start: () => { starts++; complete(); } });
    await done; calls.cancel(); return starts === 1;
  })()`), true);
  assert.equal(await evaluate(`(async () => {
    document.getElementById("access-code").value = "synthetic-no-secret";
    document.getElementById("online-consent").checked = true;
    await document.getElementById("access-form").onsubmit({ preventDefault() {} });
    if (!document.getElementById("access-notice").textContent.includes("unlocked for")) return false;
    await document.getElementById("lock-online").onclick();
    return document.getElementById("access-notice").textContent === "Online calls locked.";
  })()`), true);
  assert.equal(posts, 3); assert.equal(deletes, 4); assert.equal(exceptions, 0);
});

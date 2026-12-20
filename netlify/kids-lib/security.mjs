import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const SESSION_SECONDS = 1800;
export const readSetting = name => globalThis.Netlify?.env?.get(name) ?? process.env[name];
export const json = (data, status = 200, headers = {}) => Response.json(data, {
  status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, noarchive", ...headers },
});
export function sameOrigin(request) {
  const url = new URL(request.url);
  return (url.protocol === "https:" || ["localhost", "127.0.0.1"].includes(url.hostname)) && !url.search && request.headers.get("origin") === url.origin &&
    request.headers.get("x-santa-request") === "1" &&
    !["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site"));
}
export function deploymentAllowed(request, context = {}) {
  const url = new URL(request.url);
  // A production request URL is not an authorization source: trust Netlify's
  // deploy context and site URL, never forwarded host/proto headers.
  if (context.deploy?.context === "production") {
    try {
      const site = context.site;
      if (site?.name !== "melo-kids" || !site.url) return false;
      const allowed = new Set(["https://kids.melo.ink", "https://melo-kids.netlify.app"]);
      if (!allowed.has(new URL(site.url).origin)) return false;
      if (/^[a-f0-9]+$/.test(context.deploy.id || "")) allowed.add(`https://${context.deploy.id}--${site.name}.netlify.app`);
      return url.protocol === "https:" && allowed.has(url.origin);
    } catch { return false; }
  }
  // Only the custom loopback server supplies this private in-process marker.
  return context.localDevelopment === true && context.ip &&
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(context.ip) &&
    url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
}
export function configured(code) { return typeof code === "string" && code.length >= 32 && code.length <= 256; }
const digest = value => createHash("sha256").update(value).digest();
export function equalCode(a, b) { return typeof a === "string" && a.length <= 256 && timingSafeEqual(digest(a), digest(b)); }
const cookieName = request => new URL(request.url).protocol === "https:" ? "__Host-santa" : "santa-local";
const signature = (payload, code, origin) => createHmac("sha256", code).update("santa-session-v1:" + origin + ":" + payload).digest("base64url");
export function createSession(request, code, now = Date.now()) {
  const generation = randomUUID(), expiresAt = (Math.floor(now / 1000) + SESSION_SECONDS) * 1000;
  const payload = Buffer.from(JSON.stringify({ id: generation, consent: true, exp: expiresAt / 1000 })).toString("base64url");
  return { generation, expiresAt, cookie: cookie(request, payload + "." + signature(payload, code, new URL(request.url).origin), SESSION_SECONDS) };
}
export function sessionCookie(request, code, now = Date.now()) { return createSession(request, code, now).cookie; }
export function cookie(request, value = "", age = 0) {
  const secure = new URL(request.url).protocol === "https:";
  return `${cookieName(request)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? "; Secure" : ""}`;
}
export function authenticate(request, code, now = Date.now()) {
  if (!configured(code)) return null;
  try {
    const value = (request.headers.get("cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookieName(request) + "="))?.split("=").slice(1).join("=");
    if (!value || value.length > 512) return null;
    const [payload, mac, extra] = value.split(".");
    if (!payload || !mac || extra || !/^[\w-]+$/.test(mac)) return null;
    const expected = signature(payload, code, new URL(request.url).origin);
    if (!equalCode(mac, expected)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString());
    const seconds = Math.floor(now / 1000);
    if (session.consent !== true || !/^[\da-f-]{36}$/.test(session.id) || !Number.isInteger(session.exp) || session.exp <= seconds || session.exp > seconds + SESSION_SECONDS) return null;
    return session;
  } catch { return null; }
}
export async function readJSON(request, maxBytes) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw 415;
  if (Number(request.headers.get("content-length")) > maxBytes) throw 413;
  const reader = request.body?.getReader();
  if (!reader) throw 400;
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw 413; }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) { throw typeof error === "number" ? error : 400; }
  finally { reader.releaseLock(); }
}

// Supplementary limits for one warm process. NOT a distributed daily quota.
// Netlify's platform per-IP rule is the cross-instance protection.
export function createLimiter(now = Date.now) {
  const entries = new Map();
  return (key, max, duration) => {
    const time = now();
    for (const [k, v] of entries) if (v.until <= time) entries.delete(k);
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= 2048) return false;
      entries.set(key, entry = { count: 0, until: time + duration });
    }
    if (entry.count >= max) return false;
    entry.count++;
    return true;
  };
}

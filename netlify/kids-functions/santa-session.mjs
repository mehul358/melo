import { authenticate, configured, cookie, createLimiter, deploymentAllowed, equalCode, json, readJSON, readSetting, sameOrigin, createSession } from "../kids-lib/security.mjs";

export function createSessionHandler({ getAccessCode = () => readSetting("SANTA_ACCESS_CODE"), limit = createLimiter(), now = Date.now, allowRequest = deploymentAllowed } = {}) {
  return async (request, context = {}) => {
    try {
      if (!allowRequest(request, context)) return json({ error: "Online calls are disabled on this deployment." }, 503);
      if (request.method !== "POST") return json({ error: "Use POST." }, 405);
      if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
      // Use only platform-supplied IP, never a client-supplied forwarding header.
      if (!limit("login:" + (context.ip || "unknown"), 5, 60000)) return json({ error: "Please wait before trying again." }, 429, { "Retry-After": "60" });
      const code = getAccessCode();
      if (!configured(code)) return json({ error: "Online calls are locked. Ask the site owner to finish access setup." }, 503);
      const data = await readJSON(request, 512);
      if (!data || data.consent !== true || !equalCode(data.code, code)) return json({ error: "Access code not accepted." }, 401);
      const session = createSession(request, code, now());
      return json({ authorized: true, generation: session.generation, expiresAt: session.expiresAt }, 200, { "Set-Cookie": session.cookie });
    } catch (error) {
      return json({ error: "Access request could not be completed." }, typeof error === "number" ? error : 503);
    }
  };
}
export default createSessionHandler();
export const config = { path: "/api/santa-session", rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] } };

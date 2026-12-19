import { authenticate, deploymentAllowed, json, readSetting } from "../kids-lib/security.mjs";
export function createStatusHandler({ getAccessCode = () => readSetting("SANTA_ACCESS_CODE"), now = Date.now, allowRequest = deploymentAllowed } = {}) {
  return (request, context = {}) => {
    try {
      if (!allowRequest(request, context)) return json({ error: "Online calls are disabled on this deployment." }, 503);
      if (request.method !== "GET") return json({ error: "Use GET." }, 405);
      if (new URL(request.url).search || ["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site"))) return json({ error: "Not allowed." }, 403);
      const session = authenticate(request, getAccessCode(), now());
      return json({ authorized: !!session, generation: session?.id || "", expiresAt: session ? session.exp * 1000 : 0 });
    } catch { return json({ error: "Session status is unavailable." }, 503); }
  };
}
export default createStatusHandler();
export const config = { path: "/api/santa-status", rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] } };

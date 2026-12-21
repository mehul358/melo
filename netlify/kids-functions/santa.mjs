import { rules, checkedReply, inputSafety } from "../../sites/kids/santa/conversation.js";

import { authenticate, configured, createLimiter, deploymentAllowed, json, readJSON, readSetting, sameOrigin } from "../kids-lib/security.mjs";

export const GEMINI_MODEL = "gemini-3.5-flash-lite";

// Dependencies are injected in offline tests; credentials are server-only.
export function createSantaHandler({ getApiKey, fetchImpl = fetch,
  getAccessCode = () => readSetting("SANTA_ACCESS_CODE"), limit = createLimiter(), now = Date.now, allowRequest = deploymentAllowed }) {
  const inFlight = new Set();
  return async function handler(request, context = {}) {
    try {
      if (!allowRequest(request, context)) return json({ error: "Online calls are disabled on this deployment." }, 503);
      if (request.method !== "POST") return json({ error: "Use POST." }, 405);
      if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
      const code = getAccessCode();
      if (!configured(code)) return json({ error: "Online calls are locked. Ask a grown-up to finish access setup." }, 503);
      const session = authenticate(request, code, now());
      if (!session || request.headers.get("x-santa-generation") !== session.id) return json({ error: "Ask a grown-up to unlock online calls in Grown-ups." }, 401);
      let history;
      try { ({ history } = await readJSON(request, 8000)); }
      catch (error) { return json({ error: "Invalid call request." }, typeof error === "number" ? error : 400); }
      if (!Array.isArray(history) || !history.length || history.length > 24 ||
          history.at(-1)?.role !== "user" || history.some(m => !["user", "assistant"].includes(m?.role) ||
            typeof m.content !== "string" || !m.content.trim() || m.content.length > 1000)) {
        return json({ error: "Invalid call context." }, 400);
      }
      if (history.some(message => inputSafety(message.content))) return json({ error: "Please keep personal details and sensitive topics out of online calls." }, 400);
      request.signal.throwIfAborted();
      if (!limit("session:" + session.id, 20, 1800000) ||
          !limit("minute", 10, 60000) || !limit("day:" + new Date(now()).toISOString().slice(0, 10), 100, 86400000)) {
        return json({ error: "Santa needs a break. Please try again later." }, 429, { "Retry-After": "60" });
      }
      if (inFlight.has(session.id)) return json({ error: "Santa is still answering. Please wait." }, 429);
      const key = getApiKey();
      if (!key) return json({ error: "Online Santa needs GEMINI_API_KEY on the server. A grown-up can select local AI in settings." }, 503);
      inFlight.add(session.id);
      try {
        const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
          method: "POST", redirect: "error",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: rules }] },
            contents: history.map(({ role, content }) => ({
              role: role === "assistant" ? "model" : "user", parts: [{ text: content }],
            })),
            generationConfig: { maxOutputTokens: 128, candidateCount: 1 },
          }),
        });
        if (response.status === 429) return json({ error: "Santa’s free AI quota is busy or used up. Please try again later, or choose on-device AI in settings." }, 429);
        if (!response.ok) return json({ error: "Santa couldn’t connect to online AI. Please try again." }, 502);
        const data = await readJSON(response, 16000);
        const candidate = data.candidates?.[0];
        // Never speak a blocked, truncated or unfinished response, or thinking text.
        if (data.promptFeedback?.blockReason || candidate?.finishReason !== "STOP") {
          return json({ error: "Santa couldn’t finish that reply. Please try again." }, 502);
        }
        const raw = (candidate.content?.parts || [])
          .filter(part => typeof part.text === "string" && !part.thought)
          .map(part => part.text).join(" ");
        const reply = checkedReply(raw);
        if (!reply) return json({ error: "Santa couldn’t finish that reply. Please try again." }, 502);
        if (reply.includes(key) || reply.includes(code)) return json({ error: "Santa couldn’t finish that reply." }, 502);
        return json({ reply });
      } catch {
        return json({ error: "Santa’s connection timed out. Please try again." }, 504);
      } finally { inFlight.delete(session.id); }
    } catch { return json({ error: "Online calls are unavailable. Please try again later." }, 503); }
  };
}

export default createSantaHandler({ getApiKey: () => readSetting("GEMINI_API_KEY") });

export const config = {
  path: "/api/santa",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

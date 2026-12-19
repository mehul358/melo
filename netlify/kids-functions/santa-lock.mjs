import { cookie, json, sameOrigin } from "../kids-lib/security.mjs";
// Deletion needs no secret, provider, login budget or status request. Do not put
// it behind the unlock/status rate rule. Platform-wide controls still apply.
export default function lock(request) {
  if (request.method !== "DELETE") return json({ error: "Use DELETE." }, 405);
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  return json({ authorized: false }, 200, { "Set-Cookie": cookie(request) });
}
export const config = { path: "/api/santa-lock" };

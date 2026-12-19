import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Review-only audit for a Kids PR. Do not impose this on unrelated category PRs.
// Includes committed AND pending changes, unlike a diff against HEAD alone.
export function auditKidsIsolation(git = args => execFileSync("git", args, { encoding: "utf8" })) {
  const base = git(["merge-base", "HEAD", "origin/main"]).trim();
  if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Cannot establish the review merge base.");
  const names = git(["diff", base, "--name-only", "--", ".", ":!.env", ":!.env.*"]).trim().split("\n").filter(Boolean);
  if (names.some(path => /^(?:sites\/(?:home|travel|dev|tools)\/|netlify\/functions\/)/.test(path) || path === "netlify.toml")) {
    throw new Error("The Kids review includes another deploy target.");
  }
  return base;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { auditKidsIsolation(); console.log("Kids isolation audit passed against the cached main merge base."); }
  catch { console.error("Kids isolation audit failed; inspect non-secret file metadata before proceeding."); process.exitCode = 1; }
}

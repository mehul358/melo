import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
export const CODE_QUEST_BASE = "e784c9aa2f895cea82ea5a912f346383a85634aa";
// One-time submission audit, not a permanent ban on future Code Quest changes.
export function auditIntegration(git = args => execFileSync("git", args, { encoding: "utf8" })) {
  const changed = git(["diff", CODE_QUEST_BASE, "--name-only", "--", "sites/kids/code-quest", "sites/home", "sites/travel", "sites/dev", "sites/tools"]);
  if (changed.trim()) throw new Error("Integration changed a protected base feature or other category.");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { auditIntegration(); console.log("Integration preserves Code Quest e784c9a and the other category sources."); }
  catch { console.error("Integration preservation audit failed."); process.exitCode = 1; }
}

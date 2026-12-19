import { readFile, mkdir, rm, writeFile, lstat } from "node:fs/promises";
import { resolve, join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const KIDS_SOURCE = resolve(import.meta.dirname, "../sites/kids");
export const KIDS_PUBLIC = resolve(import.meta.dirname, "../dist/kids");
const inventoryPath = new URL("./kids-public-assets.json", import.meta.url);
const text = new Set([".html", ".css", ".js", ".mjs", ".json", ".svg", ".txt", ".webmanifest"]);
export function unsafePublicText(value) {
  return /AIza[\w-]{30,}|sk-(?:proj-)?[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(value) ||
    /(?:GEMINI_API_KEY|SANTA_ACCESS_CODE|api[_-]?key|access[_-]?token)\s*[=:]\s*["'][^"'\n]{8,}["']/i.test(value) ||
    /process\.env|Netlify\.env/.test(value);
}
export function validateReferences(assets) {
  const files = new Map(assets);
  for (const [path, data] of assets) {
    if (!text.has(extname(path)) && path !== "_headers") continue;
    const source = data.toString("utf8");
    const refs = [...source.matchAll(/(?:src|href)=["']([^"']+)["']/gi),
      ...source.matchAll(/url\(\s*["']?([^\s)'";]+)["']?\s*\)/g),
      ...source.matchAll(/(?:fetch\(\s*|new URL\(\s*|import\(\s*|(?:^|\n)\s*import[^;\n]*?from\s*)["']([^"'$]+)["']/g)].map(m => m[1]);
    if (path.endsWith(".webmanifest")) refs.push(...(JSON.parse(source).icons || []).map(icon => icon.src));
    for (const ref of refs) {
      if (/^(?:[a-z]+:|\/\/|#|\?)/i.test(ref) || ref.includes("${")) continue;
      if (ref.startsWith("/api/") && ["/api/santa", "/api/santa-session", "/api/santa-status", "/api/santa-lock"].includes(ref)) continue;
      const base = new URL(ref, "https://assets.invalid/" + path).pathname.slice(1);
      let feature = dirname(path);
      while (feature !== "." && !files.has(feature + "/index.html")) feature = dirname(feature);
      const candidates = [base, new URL(ref, "https://assets.invalid/" + (feature === "." ? "" : feature + "/")).pathname.slice(1)];
      if (!candidates.some(name => files.has(name) || files.has(name.replace(/\/$/, "") + "/index.html") || name === "" && files.has("index.html"))) {
        throw new Error("Public artifact has an unresolved local reference.");
      }
    }
  }
}
export async function assertNoRootConfig(root = resolve(import.meta.dirname, "..")) {
  try { await lstat(resolve(root, "netlify.toml")); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw new Error("Root Netlify configuration is forbidden for the UI-controlled Kids build.");
}
export async function buildKids(source = KIDS_SOURCE, output = KIDS_PUBLIC, inventory) {
  await assertNoRootConfig();
  inventory ??= JSON.parse(await readFile(inventoryPath, "utf8"));
  const paths = [...inventory.required];
  for (const [feature, optional] of Object.entries(inventory.optionalFeatures || {})) {
    try { await lstat(join(source, feature)); paths.push(...optional); }
    catch (error) { if (error.code !== "ENOENT") throw error; }
  }
  const assets = [];
  for (const path of paths) {
    if (path.split("/").some(part => part.startsWith(".") || /^(?:functions|logs|tests|node_modules)$/.test(part)) || /(?:credential|secret|request[-_.]?log|transcript)/i.test(path)) throw new Error("Invalid public asset inventory.");
    // Check every parent before opening content; no symlink can escape inventory.
    let current = source;
    for (const part of path.split("/")) {
      current = join(current, part);
      if ((await lstat(current)).isSymbolicLink()) throw new Error("Publish safety check rejected a symbolic link.");
    }
    const data = await readFile(join(source, path));
    if ((text.has(extname(path)) || path === "_headers") && unsafePublicText(data.toString("utf8"))) throw new Error("Publish safety check rejected potential credential content.");
    assets.push([path, data]);
  }
  validateReferences(assets);
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const [path, data] of assets) {
    await mkdir(dirname(join(output, path)), { recursive: true });
    await writeFile(join(output, path), data);
  }
  return assets.length;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(`Prepared ${await buildKids()} reviewed public Kids assets.`); }
  catch { console.error("Kids publish safety checks failed; no secret values are shown."); process.exitCode = 1; }
}

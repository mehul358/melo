import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = join(root, "sites/kids");
const inventory = readFileSync(join(root, "scripts/kids-public-files.txt"), "utf8").trim().split(/\r?\n/);

test("the static Kids artifact preserves all four experiences and only reviewed assets", () => {
  const expected = ["_headers", "index.html", "styles.css"];
  for (const [feature, count] of [["code-quest", 10], ["languages", 4], ["hindi", 34], ["portugal", 21]]) {
    const files = readdirSync(join(source, feature), { recursive: true })
      .filter(name => !name.startsWith("tests/") && /\.(?:html|css|m?js|json|webmanifest|png|ico|mp4)$/.test(name));
    assert.equal(files.length, count, feature);
    for (const file of files) expected.push(feature + "/" + file);
  }
  assert.deepEqual([...inventory].sort(), expected.sort());
  const output = join(root, "dist/kids");
  const published = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter(entry => !entry.isDirectory()).map(entry => join(entry.parentPath, entry.name));
  assert.deepEqual(published.sort(), expected.map(file => join(output, file)).sort());
  for (const file of expected) {
    assert.ok(readFileSync(join(output, file)).equals(readFileSync(join(source, file))), file);
  }
  const cards = [...readFileSync(join(output, "index.html"), "utf8").matchAll(/class="site-card [^"]+" href="([^"]+)"/g)];
  assert.deepEqual(cards.map(match => match[1]), ["code-quest/", "languages/", "hindi/", "portugal/"]);
  assert.equal(existsSync(join(root, "netlify.toml")), false);
  const functions = join(root, "netlify/kids-functions");
  assert.deepEqual(existsSync(functions) ? readdirSync(functions) : [], []);
});

test("published wildcard headers match the Kids configuration", () => {
  const config = readFileSync(join(source, "netlify.toml"), "utf8");
  assert.ok(config.includes('for = "/*"'));
  const headers = [...config.matchAll(/^ *([\w-]+) = "([^"]+)"/gm)]
    .filter(([, name]) => name.includes("-")).map(([, name, value]) => "  " + name + ": " + value);
  assert.equal(headers.length, 3);
  assert.equal(readFileSync(join(root, "dist/kids/_headers"), "utf8"), ["/*", ...headers, ""].join("\n"));
});

test("the root build excludes extras, cleans stale output and rejects missing or linked files", t => {
  const base = mkdtempSync(join(tmpdir(), "kids-static-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  mkdirSync(join(base, "scripts"));
  copyFileSync(join(root, "scripts/build-kids.mjs"), join(base, "scripts/build-kids.mjs"));
  writeFileSync(join(base, "scripts/kids-public-files.txt"), "demo/index.html\n");
  const dir = join(base, "sites/kids/demo");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "extra.html"), "unlisted");
  const run = () => execFileSync(process.execPath, ["scripts/build-kids.mjs"], { cwd: base, stdio: "pipe", env: {} });
  assert.throws(run, /ENOENT/);
  symlinkSync("extra.html", join(dir, "index.html"));
  assert.throws(run, /Unexpected link/);
  rmSync(join(dir, "index.html"));
  writeFileSync(join(dir, "index.html"), "listed");
  run();
  const out = join(base, "dist/kids/demo");
  writeFileSync(join(out, "stale.html"), "old");
  run();
  assert.deepEqual(readdirSync(out), ["index.html"]);
});

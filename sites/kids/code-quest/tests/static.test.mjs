import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("the game page has unique ids and every app id selector exists", async () => {
  const [html, app] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("app.js", root), "utf8"),
  ]);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, "HTML ids must be unique");
  const appIds = [...app.matchAll(/\$\("#([^"]+)"\)/g)].map((match) => match[1]);
  for (const id of appIds) assert.ok(ids.includes(id), `missing HTML id: ${id}`);
});

test("social metadata and launcher entry point to Code Quest", async () => {
  const [html, launcher] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("../index.html", root), "utf8"),
  ]);
  assert.match(html, /https:\/\/kids\.melo\.ink\/code-quest\/og\.png/);
  assert.match(html, /https:\/\/kids\.melo\.ink\/code-quest\//);
  assert.match(launcher, /href="code-quest\/"/);
});

test("the game does not collect names, analytics, or remote gameplay data", async () => {
  const files = await Promise.all([
    "app.js", "engine.mjs", "editor.mjs", "storage.mjs", "game-data.mjs",
  ].map((name) => readFile(new URL(name, root), "utf8")));
  const source = files.join("\n");
  assert.doesNotMatch(source, /\bfetch\s*\(/);
  assert.doesNotMatch(source, /XMLHttpRequest|sendBeacon|analytics|telemetry/i);
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.doesNotMatch(html, /<(?:input|textarea)\b|contenteditable/i);
});

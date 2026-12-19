import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

test("the mobile layout includes touch, safe-area, and reduced-motion safeguards", async () => {
  const [html, css] = await Promise.all([
    readFile(new URL("index.html", root), "utf8"),
    readFile(new URL("styles.css", root), "utf8"),
  ]);
  assert.match(html, /viewport-fit=cover/);
  assert.match(css, /min-height:\s*48px/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /@media \(max-width: 560px\)/);
  assert.match(css, /@media \(max-width: 370px\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /min-width:\s*320px/);
});

test("primary game controls have visible text and semantic labels", async () => {
  const html = await readFile(new URL("index.html", root), "utf8");
  assert.match(html, /aria-label="Program controls"/);
  assert.match(html, /id="run-button"[^>]*>▶ Run code</);
  assert.match(html, /id="hint-button"[^>]*>💡 Tiny clue</);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /role="img" aria-describedby="board-description"/);
});

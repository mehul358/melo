import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { LEVELS } from "../game-data.mjs";
import { isLevelUnlocked } from "../storage.mjs";

test("the expanded curriculum has twenty directly selectable trails", () => {
  assert.equal(LEVELS.length, 20);
  const blankState = { levels: {} };
  LEVELS.forEach((level, index) => {
    assert.equal(isLevelUnlocked(LEVELS, blankState, index), true, level.id);
  });
});

test("loops and conditions arrive early without skipping the basics", () => {
  assert.equal(LEVELS[0].concept, "Command → action");
  assert.equal(LEVELS[1].concept, "Sequence");
  assert.equal(LEVELS[2].concept, "Turns");
  assert.ok(LEVELS[3].requiredOps.includes("repeat"), "trail 4 introduces a loop");
  assert.ok(LEVELS[5].requiredOps.includes("ifPath"), "trail 6 introduces a condition");
});

test("the UI exposes direct navigation and an explicit maze color key", async () => {
  const [html, app, css] = await Promise.all([
    readFile(new URL("../index.html", import.meta.url), "utf8"),
    readFile(new URL("../app.js", import.meta.url), "utf8"),
    readFile(new URL("../clarity.css", import.meta.url), "utf8"),
  ]);
  assert.match(html, /id="level-select"/);
  assert.match(html, /Yellow path/);
  assert.match(html, /Green hedge/);
  assert.match(app, /elements\.levelSelect\.addEventListener\("change"/);
  assert.match(css, /\.cell\.path\s*\{[^}]*#ffe36b/s);
  assert.match(css, /\.cell\.wall\s*\{[^}]*#2f805f/s);
});

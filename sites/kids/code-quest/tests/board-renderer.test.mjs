import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const appSource = await readFile(new URL("../app.js", import.meta.url), "utf8");

test("base tiles use explicit grid coordinates so overlays never shift the path", () => {
  assert.match(appSource, /cell\.style\.gridColumn = x \+ 1/);
  assert.match(appSource, /cell\.style\.gridRow = y \+ 1/);
  assert.match(appSource, /isGoal \? " goal-cell"/);
});


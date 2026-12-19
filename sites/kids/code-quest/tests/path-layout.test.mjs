import test from "node:test";
import assert from "node:assert/strict";

import { LEVELS } from "../game-data.mjs";
import { validateLevel } from "../engine.mjs";

test("every walkable square belongs to the intended route", () => {
  LEVELS.forEach((level) => {
    const validation = validateLevel(level);
    assert.equal(validation.valid, true, `${level.id}: ${validation.errors.join(" ")}`);
  });
});

test("level validation rejects a yellow path that continues beyond the goal", () => {
  const source = LEVELS[0];
  const level = structuredClone(source);
  level.board.rows[1] = "#...#";

  const validation = validateLevel(level);

  assert.equal(validation.valid, false);
  assert.match(validation.errors.join(" "), /(unused path cells|other end of the path)/);
});


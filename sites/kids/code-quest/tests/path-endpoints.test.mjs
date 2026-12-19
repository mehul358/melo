import test from "node:test";
import assert from "node:assert/strict";

import { LEVELS } from "../game-data.mjs";
import { validateLevel } from "../engine.mjs";

test("every trail has exactly two visual endpoints: GO and END", () => {
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  LEVELS.forEach((level) => {
    const degree = ({ x, y }) => directions.filter(([dx, dy]) => level.board.rows[y + dy]?.[x + dx] === ".").length;
    assert.equal(degree(level.board.start), 1, `${level.id} start should be an endpoint`);
    assert.equal(degree(level.board.goal), 1, `${level.id} goal should be an endpoint`);
  });
});

test("level validation rejects a closed path with no clear finish", () => {
  const level = structuredClone(LEVELS.find((item) => item.id === "l16-around-pond"));
  level.board = {
    rows: ["####", "#..#", "#..#", "####"],
    start: { x: 1, y: 1, facing: "east" },
    goal: { x: 1, y: 2 },
  };
  level.referenceProgram.blocks[0].body = level.referenceProgram.blocks[0].body.slice(0, 2);

  const validation = validateLevel(level);

  assert.equal(validation.valid, false);
  assert.match(validation.errors.join(" "), /end of the path/);
});


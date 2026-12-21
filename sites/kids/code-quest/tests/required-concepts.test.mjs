import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../game-data.mjs";
import { executeProgram } from "../engine.mjs";

const moves = (count) => Array.from({ length: count }, (_, index) => ({ id: `m-${index}`, op: "move" }));

test("trail 4 asks the child to practice the newly introduced loop", () => {
  const level = LEVELS[3];
  const result = executeProgram({ version: 1, blocks: moves(4) }, level);
  assert.equal(result.outcome, "invalid-program");
  assert.match(result.error, /Repeat/);
});

test("trail 6 asks the child to practice the newly introduced condition", () => {
  const level = LEVELS[5];
  const blocks = [
    ...moves(2),
    { id: "turn", op: "turn", direction: "left" },
    { id: "m-3", op: "move" },
    { id: "m-4", op: "move" },
  ];
  const result = executeProgram({ version: 1, blocks }, level);
  assert.equal(result.outcome, "invalid-program");
  assert.match(result.error, /If Path/);
});

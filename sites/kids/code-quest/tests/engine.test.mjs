import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../game-data.mjs";
import {
  executeProgram,
  hasPath,
  isGoalReachable,
  scoreProgram,
  turnFacing,
  validateLevel,
} from "../engine.mjs";

test("every level is reachable and its reference code earns three stars", () => {
  for (const level of LEVELS) {
    const validation = validateLevel(level);
    assert.deepEqual(validation.errors, [], level.id);
    assert.equal(isGoalReachable(level), true, level.id);
    assert.equal(executeProgram(level.referenceProgram, level).outcome, "goal", level.id);
    assert.equal(scoreProgram(level.referenceProgram, level), 3, level.id);
  }
});

test("turns wrap in both directions", () => {
  assert.equal(turnFacing("north", "left"), "west");
  assert.equal(turnFacing("west", "right"), "north");
  assert.equal(turnFacing("south", "left"), "east");
  assert.equal(turnFacing("east", "right"), "south");
});

test("a wall collision keeps Pip in place and reports the source block", () => {
  const level = LEVELS[0];
  const program = { version: 1, blocks: [{ id: "a", op: "move" }, { id: "b", op: "move" }] };
  const result = executeProgram(program, level);
  assert.equal(result.outcome, "goal", "the goal halts execution before the extra block");

  const reverseLevel = {
    ...level,
    board: { ...level.board, start: { x: 1, y: 1, facing: "west" } },
  };
  const wall = executeProgram({ version: 1, blocks: [{ id: "wall", op: "move" }] }, reverseLevel);
  assert.equal(wall.outcome, "wall");
  assert.deepEqual(wall.finalState, reverseLevel.board.start);
  assert.equal(wall.trace.at(-1).blockId, "wall");
});

test("repeat executes its body exactly the selected number of times", () => {
  const level = LEVELS.find((item) => item.id === "l06-super-repeat");
  const result = executeProgram(level.referenceProgram, level);
  assert.equal(result.outcome, "goal");
  assert.equal(result.primitiveActions, 4);
  assert.equal(result.trace.filter((event) => event.kind === "loop").length, 4);
});

test("until-goal checks the goal before its first iteration", () => {
  const source = LEVELS.find((item) => item.id === "l07-until-star");
  const level = { ...source, board: { ...source.board, start: { ...source.board.goal, facing: "east" } } };
  const result = executeProgram(source.referenceProgram, level);
  assert.equal(result.outcome, "goal");
  assert.equal(result.primitiveActions, 0);
  assert.equal(result.trace.length, 0);
});

test("relative path conditions use Pip's current facing", () => {
  const level = LEVELS.find((item) => item.id === "l08-path-detective");
  assert.equal(hasPath(level, { x: 3, y: 3, facing: "east" }, "left"), true);
  assert.equal(hasPath(level, { x: 2, y: 3, facing: "east" }, "left"), false);
  assert.equal(hasPath(level, { x: 3, y: 2, facing: "north" }, "ahead"), true);
});

test("reaching the goal inside nested blocks halts every enclosing block", () => {
  const level = LEVELS.find((item) => item.id === "l08-path-detective");
  const result = executeProgram(level.referenceProgram, level);
  assert.equal(result.outcome, "goal");
  assert.deepEqual(result.finalState, { ...level.board.goal, facing: "north" });
  assert.equal(result.primitiveActions, 5);
});

test("same input produces the same deterministic trace", () => {
  const level = LEVELS[3];
  assert.deepEqual(executeProgram(level.referenceProgram, level), executeProgram(level.referenceProgram, level));
});

test("runtime caps stop oversized programs without throwing", () => {
  const level = LEVELS[1];
  const program = {
    version: 1,
    blocks: [
      { id: "m1", op: "move" },
      { id: "m2", op: "move" },
      { id: "m3", op: "move" },
    ],
  };
  const result = executeProgram(program, level, { maxPrimitiveActions: 2 });
  assert.equal(result.outcome, "action-limit");
  assert.equal(result.primitiveActions, 3);
});

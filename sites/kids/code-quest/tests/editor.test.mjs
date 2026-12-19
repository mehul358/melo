import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteBlock,
  insertBlock,
  moveBlock,
  nodeCount,
  programDepth,
  sanitizeProgram,
  updateBlock,
} from "../editor.mjs";

const empty = () => ({ version: 1, blocks: [] });

test("tap insertion can build nested code with stable ids", () => {
  let program = insertBlock(empty(), null, { id: "loop", op: "repeat", count: 2, body: [] }, { maxBlocks: 4, maxDepth: 2 }).program;
  program = insertBlock(program, "loop", { id: "move", op: "move" }, { maxBlocks: 4, maxDepth: 2 }).program;
  assert.equal(nodeCount(program), 2);
  assert.equal(programDepth(program), 2);
  assert.equal(program.blocks[0].body[0].id, "move");
});

test("insertion rejects block and nesting limits without changing the program", () => {
  const source = { version: 1, blocks: [{ id: "loop", op: "repeat", count: 2, body: [{ id: "move", op: "move" }] }] };
  const tooMany = insertBlock(source, null, { id: "extra", op: "move" }, { maxBlocks: 2, maxDepth: 3 });
  assert.equal(tooMany.ok, false);
  assert.equal(nodeCount(tooMany.program), 2);

  const tooDeep = insertBlock(source, "loop", { id: "nested", op: "repeat", count: 2, body: [{ id: "deep", op: "move" }] }, { maxBlocks: 5, maxDepth: 2 });
  assert.equal(tooDeep.ok, false);
  assert.equal(tooDeep.reason, "depth-limit");
});

test("reorder, update, and subtree deletion are immutable", () => {
  const source = { version: 1, blocks: [{ id: "a", op: "move" }, { id: "b", op: "repeat", count: 2, body: [{ id: "c", op: "move" }] }] };
  const moved = moveBlock(source, "b", "up");
  assert.equal(moved.program.blocks[0].id, "b");
  assert.equal(source.blocks[0].id, "a");
  const updated = updateBlock(moved.program, "b", { count: 3 });
  assert.equal(updated.program.blocks[0].count, 3);
  const deleted = deleteBlock(updated.program, "b");
  assert.equal(nodeCount(deleted.program), 1);
});

test("sanitization rejects duplicate ids and unknown operations", () => {
  assert.equal(sanitizeProgram({ version: 1, blocks: [{ id: "x", op: "dance" }] }), null);
  assert.equal(sanitizeProgram({ version: 1, blocks: [{ id: "x", op: "move" }, { id: "x", op: "move" }] }), null);
});

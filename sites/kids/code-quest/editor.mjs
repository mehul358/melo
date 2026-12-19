export function cloneProgram(program) {
  return JSON.parse(JSON.stringify(program));
}

export function nodeCount(programOrBlocks) {
  const blocks = Array.isArray(programOrBlocks) ? programOrBlocks : programOrBlocks?.blocks ?? [];
  return blocks.reduce((total, block) => total + 1 + nodeCount(block.body ?? []), 0);
}

export function programDepth(programOrBlocks) {
  const blocks = Array.isArray(programOrBlocks) ? programOrBlocks : programOrBlocks?.blocks ?? [];
  if (!blocks.length) return 0;
  return Math.max(...blocks.map((block) => 1 + programDepth(block.body ?? [])));
}

export function findBlock(blocks, id) {
  for (const block of blocks) {
    if (block.id === id) return block;
    const nested = findBlock(block.body ?? [], id);
    if (nested) return nested;
  }
  return null;
}

function findLocation(blocks, id, parentId = null) {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block.id === id) return { list: blocks, index, block, parentId };
    const nested = findLocation(block.body ?? [], id, block.id);
    if (nested) return nested;
  }
  return null;
}

export function insertBlock(program, containerId, newBlock, limits = {}) {
  const next = cloneProgram(program);
  const target = containerId ? findBlock(next.blocks, containerId) : null;
  if (containerId && (!target || !Array.isArray(target.body))) {
    return { program, ok: false, reason: "missing-container" };
  }

  const targetList = target ? target.body : next.blocks;
  targetList.push(cloneProgram(newBlock));

  if (limits.maxBlocks && nodeCount(next) > limits.maxBlocks) {
    return { program, ok: false, reason: "block-limit" };
  }
  if (limits.maxDepth && programDepth(next) > limits.maxDepth) {
    return { program, ok: false, reason: "depth-limit" };
  }
  return { program: next, ok: true };
}

export function deleteBlock(program, id) {
  const next = cloneProgram(program);
  const location = findLocation(next.blocks, id);
  if (!location) return { program, ok: false, reason: "missing-block" };
  location.list.splice(location.index, 1);
  return { program: next, ok: true, parentId: location.parentId };
}

export function moveBlock(program, id, direction) {
  const next = cloneProgram(program);
  const location = findLocation(next.blocks, id);
  if (!location) return { program, ok: false, reason: "missing-block" };
  const offset = direction === "up" ? -1 : direction === "down" ? 1 : 0;
  const targetIndex = location.index + offset;
  if (!offset || targetIndex < 0 || targetIndex >= location.list.length) {
    return { program, ok: false, reason: "edge" };
  }
  const [block] = location.list.splice(location.index, 1);
  location.list.splice(targetIndex, 0, block);
  return { program: next, ok: true };
}

export function updateBlock(program, id, changes) {
  const next = cloneProgram(program);
  const block = findBlock(next.blocks, id);
  if (!block) return { program, ok: false, reason: "missing-block" };
  Object.assign(block, changes);
  return { program: next, ok: true };
}

export function containsBlock(program, id) {
  return Boolean(findBlock(program.blocks ?? [], id));
}

export function sanitizeProgram(program) {
  if (!program || program.version !== 1 || !Array.isArray(program.blocks)) return null;

  const seen = new Set();
  function sanitizeBlocks(blocks, depth = 1) {
    if (!Array.isArray(blocks) || depth > 3) return null;
    const clean = [];
    for (const candidate of blocks) {
      if (!candidate || typeof candidate.id !== "string" || !candidate.id || seen.has(candidate.id)) return null;
      seen.add(candidate.id);
      if (candidate.op === "move") {
        clean.push({ id: candidate.id, op: "move" });
      } else if (candidate.op === "turn" && ["left", "right"].includes(candidate.direction)) {
        clean.push({ id: candidate.id, op: "turn", direction: candidate.direction });
      } else if (candidate.op === "repeat" && Number.isInteger(candidate.count) && candidate.count >= 2 && candidate.count <= 6) {
        const body = sanitizeBlocks(candidate.body, depth + 1);
        if (!body) return null;
        clean.push({ id: candidate.id, op: "repeat", count: candidate.count, body });
      } else if (candidate.op === "repeatUntilGoal") {
        const body = sanitizeBlocks(candidate.body, depth + 1);
        if (!body) return null;
        clean.push({ id: candidate.id, op: "repeatUntilGoal", body });
      } else if (candidate.op === "ifPath" && ["ahead", "left", "right"].includes(candidate.direction)) {
        const body = sanitizeBlocks(candidate.body, depth + 1);
        if (!body) return null;
        clean.push({ id: candidate.id, op: "ifPath", direction: candidate.direction, body });
      } else {
        return null;
      }
    }
    return clean;
  }

  const blocks = sanitizeBlocks(program.blocks);
  if (!blocks || nodeCount(blocks) > 40) return null;
  return { version: 1, blocks };
}

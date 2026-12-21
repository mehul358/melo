import { nodeCount, programDepth } from "./editor.mjs";

const DIRECTIONS = ["north", "east", "south", "west"];
const DELTAS = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

export function turnFacing(facing, direction) {
  const index = DIRECTIONS.indexOf(facing);
  if (index < 0) return facing;
  const offset = direction === "left" ? -1 : 1;
  return DIRECTIONS[(index + offset + DIRECTIONS.length) % DIRECTIONS.length];
}

export function relativeFacing(facing, direction) {
  if (direction === "ahead") return facing;
  return turnFacing(facing, direction);
}

export function isOpen(level, x, y) {
  return Boolean(level.board.rows[y]?.[x] === ".");
}

export function hasPath(level, state, relativeDirection) {
  const facing = relativeFacing(state.facing, relativeDirection);
  const delta = DELTAS[facing];
  return isOpen(level, state.x + delta.x, state.y + delta.y);
}

export function isAtGoal(level, state) {
  return state.x === level.board.goal.x && state.y === level.board.goal.y;
}

function toolboxAllows(level, block) {
  return level.toolbox.some((item) => {
    if (item.op !== block.op) return false;
    if (block.op === "turn" || block.op === "ifPath") return item.direction === block.direction;
    return true;
  });
}

function possibleMove(blocks) {
  return blocks.some((block) => block.op === "move" || possibleMove(block.body ?? []));
}

export function validateProgram(program, level) {
  const errors = [];
  if (!program || program.version !== 1 || !Array.isArray(program.blocks)) {
    return { valid: false, errors: ["Program data is not recognized."] };
  }
  if (nodeCount(program) > level.maxPlacedBlocks) errors.push("Too many blocks.");
  if (programDepth(program) > level.maxDepth) errors.push("Blocks are nested too deeply.");

  const ids = new Set();
  const usedOps = new Set();
  function visit(blocks) {
    for (const block of blocks) {
      if (!block || typeof block.id !== "string" || !block.id || ids.has(block.id)) {
        errors.push("Every block needs its own id.");
        continue;
      }
      ids.add(block.id);
      usedOps.add(block.op);
      if (!toolboxAllows(level, block)) errors.push(`Block ${block.op} is not available here.`);

      if (block.op === "move") continue;
      if (block.op === "turn") {
        if (!["left", "right"].includes(block.direction)) errors.push("Turn direction is invalid.");
        continue;
      }
      if (block.op === "repeat") {
        if (!Number.isInteger(block.count) || !level.repeatCounts?.includes(block.count)) errors.push("Repeat count is invalid.");
        if (!Array.isArray(block.body) || !block.body.length) errors.push("Repeat needs a block inside.");
        else visit(block.body);
        continue;
      }
      if (block.op === "repeatUntilGoal") {
        if (!Array.isArray(block.body) || !block.body.length || !possibleMove(block.body)) {
          errors.push("Until Star needs a moving block inside.");
        } else visit(block.body);
        continue;
      }
      if (block.op === "ifPath") {
        if (!["ahead", "left", "right"].includes(block.direction)) errors.push("Path direction is invalid.");
        if (!Array.isArray(block.body) || !block.body.length) errors.push("If Path needs a block inside.");
        else visit(block.body);
        continue;
      }
      errors.push(`Unknown block ${block.op}.`);
    }
  }
  visit(program.blocks);
  if (level.requiredOps?.some((operation) => !usedOps.has(operation))) {
    errors.push(level.requiredMessage ?? "Use the new block for this trail.");
  }
  return { valid: errors.length === 0, errors };
}

export function executeProgram(program, level, runtimeOverrides = {}) {
  const validation = validateProgram(program, level);
  const state = copy(level.board.start);
  const trace = [];
  const limits = {
    maxPrimitiveActions: runtimeOverrides.maxPrimitiveActions ?? 100,
    maxControlOps: runtimeOverrides.maxControlOps ?? 500,
  };
  const ctx = { primitiveActions: 0, controlOps: 0, outcome: null };

  if (!validation.valid) {
    return {
      outcome: "invalid-program",
      finalState: state,
      primitiveActions: 0,
      controlOps: 0,
      trace,
      error: validation.errors[0],
    };
  }
  if (isAtGoal(level, state)) ctx.outcome = "goal";

  function control(blockId, kind, extra = {}) {
    ctx.controlOps += 1;
    if (ctx.controlOps > limits.maxControlOps) {
      ctx.outcome = "control-limit";
      return false;
    }
    trace.push({ kind, blockId, state: copy(state), ...extra });
    return true;
  }

  function runBlocks(blocks) {
    for (const block of blocks) {
      if (ctx.outcome) return;
      if (!control(block.id, "block")) return;

      if (block.op === "move") {
        ctx.primitiveActions += 1;
        if (ctx.primitiveActions > limits.maxPrimitiveActions) {
          ctx.outcome = "action-limit";
          return;
        }
        const before = copy(state);
        const delta = DELTAS[state.facing];
        const next = { x: state.x + delta.x, y: state.y + delta.y };
        if (!isOpen(level, next.x, next.y)) {
          trace.push({ kind: "move", blockId: block.id, before, after: copy(state), result: "wall" });
          ctx.outcome = "wall";
          return;
        }
        state.x = next.x;
        state.y = next.y;
        trace.push({ kind: "move", blockId: block.id, before, after: copy(state), result: "moved" });
        if (isAtGoal(level, state)) ctx.outcome = "goal";
        continue;
      }

      if (block.op === "turn") {
        ctx.primitiveActions += 1;
        if (ctx.primitiveActions > limits.maxPrimitiveActions) {
          ctx.outcome = "action-limit";
          return;
        }
        const before = copy(state);
        state.facing = turnFacing(state.facing, block.direction);
        trace.push({ kind: "turn", blockId: block.id, before, after: copy(state), direction: block.direction });
        continue;
      }

      if (block.op === "ifPath") {
        const result = hasPath(level, state, block.direction);
        trace.push({ kind: "condition", blockId: block.id, state: copy(state), direction: block.direction, result });
        if (result) runBlocks(block.body);
        continue;
      }

      if (block.op === "repeat") {
        for (let iteration = 1; iteration <= block.count && !ctx.outcome; iteration += 1) {
          if (!control(block.id, "loop", { iteration, count: block.count })) return;
          runBlocks(block.body);
        }
        continue;
      }

      if (block.op === "repeatUntilGoal") {
        let iteration = 0;
        while (!isAtGoal(level, state) && !ctx.outcome) {
          iteration += 1;
          if (!control(block.id, "until", { iteration })) return;
          const beforeIteration = JSON.stringify(state);
          runBlocks(block.body);
          if (!ctx.outcome && JSON.stringify(state) === beforeIteration) {
            trace.push({ kind: "stalled", blockId: block.id, state: copy(state) });
            ctx.outcome = "control-limit";
          }
        }
      }
    }
  }

  if (!ctx.outcome) runBlocks(copy(program.blocks));
  if (!ctx.outcome) ctx.outcome = isAtGoal(level, state) ? "goal" : "program-ended";
  return {
    outcome: ctx.outcome,
    finalState: copy(state),
    primitiveActions: ctx.primitiveActions,
    controlOps: ctx.controlOps,
    trace,
    error: null,
  };
}

export function scoreProgram(program, level) {
  const blocks = nodeCount(program);
  if (blocks <= level.scoring.threeStarMaxBlocks) return 3;
  if (blocks <= level.scoring.twoStarMaxBlocks) return 2;
  return 1;
}

export function validateLevel(level) {
  const errors = [];
  const width = level.board.rows[0]?.length ?? 0;
  if (!width || level.board.rows.some((row) => row.length !== width || /[^#.]/.test(row))) {
    errors.push("Board must be a rectangle made from # and . cells.");
  }
  if (!isOpen(level, level.board.start.x, level.board.start.y)) errors.push("Start must be on the path.");
  if (!isOpen(level, level.board.goal.x, level.board.goal.y)) errors.push("Goal must be on the path.");
  const neighborDeltas = Object.values(DELTAS);
  const openNeighborCount = (x, y) => neighborDeltas.filter((delta) => isOpen(level, x + delta.x, y + delta.y)).length;
  if (isOpen(level, level.board.start.x, level.board.start.y) && openNeighborCount(level.board.start.x, level.board.start.y) !== 1) {
    errors.push("Start must be one end of the path.");
  }
  if (isOpen(level, level.board.goal.x, level.board.goal.y) && openNeighborCount(level.board.goal.x, level.board.goal.y) !== 1) {
    errors.push("Goal must be the other end of the path.");
  }
  level.board.rows.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      const isEndpoint = (x === level.board.start.x && y === level.board.start.y)
        || (x === level.board.goal.x && y === level.board.goal.y);
      if (cell === "." && !isEndpoint && openNeighborCount(x, y) !== 2) {
        errors.push(`Path cell (${x}, ${y}) must connect exactly two neighboring path cells.`);
      }
    });
  });
  if (!DIRECTIONS.includes(level.board.start.facing)) errors.push("Start direction is invalid.");
  if (!level.referenceProgram) errors.push("Reference program is missing.");
  if (!errors.length) {
    const result = executeProgram(level.referenceProgram, level);
    if (result.outcome !== "goal") {
      errors.push(`Reference program ends with ${result.outcome}.`);
    } else {
      const visited = new Set([`${level.board.start.x},${level.board.start.y}`]);
      result.trace.forEach((event) => {
        if (event.kind === "move" && event.result === "moved") {
          visited.add(`${event.after.x},${event.after.y}`);
        }
      });
      const unusedPathCells = [];
      level.board.rows.forEach((row, y) => {
        [...row].forEach((cell, x) => {
          if (cell === "." && !visited.has(`${x},${y}`)) unusedPathCells.push(`(${x}, ${y})`);
        });
      });
      if (unusedPathCells.length) {
        errors.push(`Reference route leaves unused path cells: ${unusedPathCells.join(", ")}.`);
      }
    }
    if (scoreProgram(level.referenceProgram, level) !== 3) errors.push("Reference program must earn three stars.");
  }
  return { valid: errors.length === 0, errors };
}

export function isGoalReachable(level) {
  const startKey = `${level.board.start.x},${level.board.start.y}`;
  const queue = [{ x: level.board.start.x, y: level.board.start.y }];
  const visited = new Set([startKey]);
  while (queue.length) {
    const current = queue.shift();
    if (current.x === level.board.goal.x && current.y === level.board.goal.y) return true;
    for (const delta of Object.values(DELTAS)) {
      const next = { x: current.x + delta.x, y: current.y + delta.y };
      const key = `${next.x},${next.y}`;
      if (isOpen(level, next.x, next.y) && !visited.has(key)) {
        visited.add(key);
        queue.push(next);
      }
    }
  }
  return false;
}

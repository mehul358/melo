const program = (blocks) => ({ version: 1, blocks });

function compileProgram(prefix, tokens) {
  let index = 0;
  const build = (items) => items.map((token) => {
    index += 1;
    const id = `${prefix}-b${index}`;
    if (token === "M") return { id, op: "move" };
    if (token === "L" || token === "R") return { id, op: "turn", direction: token === "L" ? "left" : "right" };
    if ("repeat" in token) return { id, op: "repeat", count: token.repeat, body: build(token.body) };
    if ("until" in token) return { id, op: "repeatUntilGoal", body: build(token.until) };
    return { id, op: "ifPath", direction: token.if, body: build(token.body) };
  });
  return program(build(tokens));
}

const M = { key: "move", op: "move" };
const L = { key: "turn-left", op: "turn", direction: "left" };
const R = { key: "turn-right", op: "turn", direction: "right" };
const LEFT = { key: "ifPath-left", op: "ifPath", direction: "left" };
const RIGHT = { key: "ifPath-right", op: "ifPath", direction: "right" };
const AHEAD = { key: "ifPath-ahead", op: "ifPath", direction: "ahead" };
const UNTIL = { key: "repeatUntilGoal", op: "repeatUntilGoal" };
const REPEAT = (count) => ({ key: "repeat", op: "repeat", count });

function level(config) {
  return {
    revision: 1,
    starterProgram: program([]),
    ...config,
    starterProgram: config.starter ? compileProgram(`${config.id}-starter`, config.starter) : program([]),
    referenceProgram: compileProgram(`${config.id}-answer`, config.reference),
  };
}

export const COMMANDS = {
  move: { icon: "↑", label: "Move", className: "move" },
  "turn-left": { icon: "↶", label: "Turn left", className: "turn-left" },
  "turn-right": { icon: "↷", label: "Turn right", className: "turn-right" },
  repeat: { icon: "↻", label: "Repeat", className: "repeat" },
  repeatUntilGoal: { icon: "★", label: "Until star", className: "until" },
  "ifPath-left": { icon: "⌞", label: "If path left", className: "condition" },
  "ifPath-right": { icon: "⌟", label: "If path right", className: "condition" },
  "ifPath-ahead": { icon: "⇧?", label: "If path ahead", className: "condition" },
};

export const LEVELS = [
  level({
    id: "l01-one-hop", world: "Start Here", title: "One Hop", concept: "Command → action",
    instruction: "Tap Move. Then run your code!",
    board: { rows: ["#####", "#..##", "#####"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 2, y: 1 } },
    toolbox: [M], maxPlacedBlocks: 3, maxDepth: 1,
    scoring: { threeStarMaxBlocks: 1, twoStarMaxBlocks: 2 },
    hints: ["Pip needs one little hop.", "The purple Move block makes Pip go one yellow square.", "Want to load one Move block?"],
    reference: ["M"],
  }),
  level({
    id: "l02-follow-trail", world: "Start Here", title: "Follow the Trail", concept: "Sequence",
    instruction: "Put moves in order to cross the path.",
    board: { rows: ["######", "#....#", "######"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 4, y: 1 } },
    toolbox: [M], maxPlacedBlocks: 6, maxDepth: 1,
    scoring: { threeStarMaxBlocks: 3, twoStarMaxBlocks: 5 },
    hints: ["Three yellow squares are waiting.", "Code runs from top to bottom.", "Want to load the three Move blocks?"],
    reference: ["M", "M", "M"],
  }),
  level({
    id: "l03-which-way", world: "Start Here", title: "Which Way?", concept: "Turns",
    instruction: "Move, turn right, then reach the star.",
    board: { rows: ["#####", "#...#", "###.#", "###.#", "#####"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 3, y: 3 } },
    toolbox: [M, R], maxPlacedBlocks: 9, maxDepth: 1,
    scoring: { threeStarMaxBlocks: 5, twoStarMaxBlocks: 7 },
    hints: ["Pip can turn without moving.", "Turn right at the yellow corner.", "Want to load a path you can try?"],
    reference: ["M", "M", "R", "M", "M"],
  }),
  level({
    id: "l06-super-repeat", world: "Loops & Clues", title: "Super Repeat", concept: "First loop",
    instruction: "Put Move inside Repeat 4 to make short code.",
    board: { rows: ["#######", "#.....#", "#######"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 5, y: 1 } },
    toolbox: [M, REPEAT(4)], repeatCounts: [2, 3, 4], requiredOps: ["repeat"], requiredMessage: "Use a green Repeat block on this trail.",
    maxPlacedBlocks: 8, maxDepth: 2, scoring: { threeStarMaxBlocks: 2, twoStarMaxBlocks: 5 },
    hints: ["A loop does the blocks inside it again.", "Add Repeat 4, then add Move inside.", "Want to load the loop?"],
    reference: [{ repeat: 4, body: ["M"] }],
  }),
  level({
    id: "l04-corner-quest", world: "Loops & Clues", title: "Corner Quest", concept: "Plan a sequence",
    instruction: "Use left and right turns to follow the trail.", revision: 2,
    board: { rows: ["#######", "###...#", "###.###", "#...###", "#######"], start: { x: 1, y: 3, facing: "east" }, goal: { x: 5, y: 1 } },
    toolbox: [M, L, R], maxPlacedBlocks: 12, maxDepth: 1,
    scoring: { threeStarMaxBlocks: 8, twoStarMaxBlocks: 10 },
    hints: ["Point Pip up at the first corner.", "Try: move, move, then turn left.", "Want to load a path you can try?"],
    reference: ["M", "M", "L", "M", "M", "R", "M", "M"],
  }),
  level({
    id: "l06-left-lookout", world: "Loops & Clues", title: "Left Lookout", concept: "First condition",
    instruction: "Ask if the path is left before Pip turns.",
    board: { rows: ["#####", "###.#", "###.#", "#...#", "#####"], start: { x: 1, y: 3, facing: "east" }, goal: { x: 3, y: 1 } },
    toolbox: [M, L, LEFT], requiredOps: ["ifPath"], requiredMessage: "Use an orange If Path block on this trail.",
    maxPlacedBlocks: 10, maxDepth: 2, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 8 },
    hints: ["An If block asks a yes-or-no question.", "After two moves, ask: is there a path left?", "Want to load the condition?"],
    reference: ["M", "M", { if: "left", body: ["L"] }, "M", "M"],
  }),
  level({
    id: "l05-fix-pip", world: "Loops & Clues", title: "Fix Pip’s Code", concept: "Debugging",
    instruction: "One extra block makes Pip bonk. Find it!", startMessage: "Run this code and watch for the bug.", revision: 2,
    board: { rows: ["#####", "#...#", "###.#", "###.#", "#####"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 3, y: 3 } },
    toolbox: [M, R], maxPlacedBlocks: 9, maxDepth: 1,
    scoring: { threeStarMaxBlocks: 5, twoStarMaxBlocks: 7 },
    hints: ["Run it once and watch where Pip bonks.", "There are three Move blocks before the turn. One is extra.", "Want to load the fixed code?"],
    starter: ["M", "M", "M", "R", "M", "M"], reference: ["M", "M", "R", "M", "M"],
  }),
  level({
    id: "l07-until-star", world: "Smart Paths", title: "Until the Star", concept: "Repeat until",
    instruction: "Keep moving until Pip reaches the star.", revision: 2,
    board: { rows: ["########", "#......#", "########"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 6, y: 1 } },
    toolbox: [M, UNTIL], requiredOps: ["repeatUntilGoal"], requiredMessage: "Use a green Until Star block on this trail.",
    maxPlacedBlocks: 8, maxDepth: 2, scoring: { threeStarMaxBlocks: 2, twoStarMaxBlocks: 5 },
    hints: ["Until Star keeps checking: are we there yet?", "Put Move inside Until Star.", "Want to load the loop?"],
    reference: [{ until: ["M"] }],
  }),
  level({
    id: "l08-path-detective", world: "Smart Paths", title: "Path Detective", concept: "Condition + loop",
    instruction: "Check left while Pip keeps moving.", revision: 2,
    board: { rows: ["#####", "###.#", "###.#", "#...#", "#####"], start: { x: 1, y: 3, facing: "east" }, goal: { x: 3, y: 1 } },
    toolbox: [M, L, UNTIL, LEFT], requiredOps: ["repeatUntilGoal", "ifPath"], requiredMessage: "Use both Until Star and If Path on this trail.",
    maxPlacedBlocks: 12, maxDepth: 3, scoring: { threeStarMaxBlocks: 4, twoStarMaxBlocks: 7 },
    hints: ["A condition only runs when its question is yes.", "Inside Until Star: check left, turn left, then move.", "Want to load the detective code?"],
    reference: [{ until: [{ if: "left", body: ["L"] }, "M"] }],
  }),
  level({
    id: "l10-loop-lane", world: "Smart Paths", title: "Loop Lane", concept: "Two loops",
    instruction: "Use Repeat 2 for both straight parts.",
    board: { rows: ["#####", "###.#", "###.#", "#...#", "#####"], start: { x: 1, y: 3, facing: "east" }, goal: { x: 3, y: 1 } },
    toolbox: [M, L, REPEAT(2)], repeatCounts: [2, 3, 4], requiredOps: ["repeat"], requiredMessage: "Use a green Repeat block on this trail.",
    maxPlacedBlocks: 10, maxDepth: 2, scoring: { threeStarMaxBlocks: 5, twoStarMaxBlocks: 8 },
    hints: ["The two straight parts are the same length.", "Repeat 2 Moves, turn left, then Repeat 2 Moves.", "Want to load the two loops?"],
    reference: [{ repeat: 2, body: ["M"] }, "L", { repeat: 2, body: ["M"] }],
  }),
  level({
    id: "l11-stair-stepper", world: "Smart Paths", title: "Stair Stepper", concept: "Loop a pattern",
    instruction: "Repeat one stair-step pattern two times.",
    board: { rows: ["#######", "#######", "#######", "#####.#", "###...#", "#...###", "#######"], start: { x: 1, y: 5, facing: "east" }, goal: { x: 5, y: 3 } },
    toolbox: [M, L, R, REPEAT(2)], repeatCounts: [2, 3], requiredOps: ["repeat"], requiredMessage: "Use a green Repeat block on this trail.",
    maxPlacedBlocks: 12, maxDepth: 2, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 9 },
    hints: ["Each stair goes: two moves, left, move, right.", "Put that whole pattern inside Repeat 2.", "Want to load the stair loop?"],
    reference: [{ repeat: 2, body: ["M", "M", "L", "M", "R"] }],
  }),
  level({
    id: "l12-loop-tune-up", world: "Smart Paths", title: "Loop Tune-Up", concept: "Debug a loop",
    instruction: "The loop stops one square early. Tune it!", startMessage: "Run this loop and see where Pip stops.",
    board: { rows: ["#######", "#.....#", "#######"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 5, y: 1 } },
    toolbox: [M, REPEAT(3)], repeatCounts: [2, 3, 4], requiredOps: ["repeat"], requiredMessage: "Keep the green Repeat block and change its number.",
    maxPlacedBlocks: 6, maxDepth: 2, scoring: { threeStarMaxBlocks: 2, twoStarMaxBlocks: 4 },
    hints: ["Pip moves three times, but the star is four squares away.", "Tap the 4× chip on the Repeat block.", "Want to load the fixed loop?"],
    starter: [{ repeat: 3, body: ["M"] }], reference: [{ repeat: 4, body: ["M"] }],
  }),
  level({
    id: "l13-right-lookout", world: "Condition Camp", title: "Right Lookout", concept: "Look right",
    instruction: "Ask if the path is right before Pip turns.",
    board: { rows: ["#####", "#.###", "#.###", "#...#", "#####"], start: { x: 3, y: 3, facing: "west" }, goal: { x: 1, y: 1 } },
    toolbox: [M, R, RIGHT], requiredOps: ["ifPath"], requiredMessage: "Use an orange If Path block on this trail.",
    maxPlacedBlocks: 10, maxDepth: 2, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 8 },
    hints: ["Pip starts by facing left across the screen.", "After two moves, ask if the path is right.", "Want to load the right check?"],
    reference: ["M", "M", { if: "right", body: ["R"] }, "M", "M"],
  }),
  level({
    id: "l14-ahead-check", world: "Condition Camp", title: "Ahead Check", concept: "Look ahead",
    instruction: "Ask about the path ahead, then move three times.",
    board: { rows: ["######", "#....#", "######"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 4, y: 1 } },
    toolbox: [M, REPEAT(3), AHEAD], repeatCounts: [2, 3, 4], requiredOps: ["ifPath", "repeat"], requiredMessage: "Use both If Path and Repeat on this trail.",
    maxPlacedBlocks: 8, maxDepth: 3, scoring: { threeStarMaxBlocks: 3, twoStarMaxBlocks: 6 },
    hints: ["Put a Repeat loop inside the If Path question.", "Ask If Path Ahead, then Repeat 3 Moves.", "Want to load the ahead check?"],
    reference: [{ if: "ahead", body: [{ repeat: 3, body: ["M"] }] }],
  }),
  level({
    id: "l15-smart-zigzag", world: "Condition Camp", title: "Smart Zigzag", concept: "Left or right?",
    instruction: "Check both sides while Pip follows the yellow trail.",
    board: { rows: ["#######", "#####.#", "#####.#", "###...#", "###.###", "#...###", "#######"], start: { x: 1, y: 5, facing: "east" }, goal: { x: 5, y: 1 } },
    toolbox: [M, L, R, UNTIL, LEFT, RIGHT], requiredOps: ["repeatUntilGoal", "ifPath"], requiredMessage: "Use Until Star with orange If Path blocks.",
    maxPlacedBlocks: 14, maxDepth: 3, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 10 },
    hints: ["At each corner, only one side opens.", "Inside Until Star: check left, check right, then move.", "Want to load the smart zigzag?"],
    reference: [{ until: [{ if: "left", body: ["L"] }, { if: "right", body: ["R"] }, "M"] }],
  }),
  level({
    id: "l16-around-pond", world: "Condition Camp", title: "Around the Pond", concept: "Repeat a turn", revision: 2,
    instruction: "Repeat Move, Move, Turn right around the pond.",
    board: { rows: ["#####", "#...#", "###.#", "#...#", "#####"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 1, y: 3 } },
    toolbox: [M, R, REPEAT(3)], repeatCounts: [2, 3, 4], requiredOps: ["repeat"], requiredMessage: "Use a green Repeat block on this trail.",
    maxPlacedBlocks: 9, maxDepth: 2, scoring: { threeStarMaxBlocks: 4, twoStarMaxBlocks: 7 },
    hints: ["The same two-moves-and-turn pattern happens three times.", "Put Move, Move, and Turn right inside Repeat 3.", "Want to load the pond loop?"],
    reference: [{ repeat: 3, body: ["M", "M", "R"] }],
  }),
  level({
    id: "l17-loop-inside-loop", world: "Master Trails", title: "Loop Inside a Loop", concept: "Nested loops",
    instruction: "Put a tiny Move loop inside the stair loop.",
    board: { rows: ["#######", "#######", "#######", "#####.#", "###...#", "#...###", "#######"], start: { x: 1, y: 5, facing: "east" }, goal: { x: 5, y: 3 } },
    toolbox: [M, L, R, REPEAT(2)], repeatCounts: [2, 3], requiredOps: ["repeat"], requiredMessage: "Use the green Repeat blocks on this trail.",
    maxPlacedBlocks: 11, maxDepth: 3, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 9 },
    hints: ["The outer loop makes two stairs.", "Inside it, Repeat 2 Moves, turn left, move, turn right.", "Want to load the nested loops?"],
    reference: [{ repeat: 2, body: [{ repeat: 2, body: ["M"] }, "L", "M", "R"] }],
  }),
  level({
    id: "l18-check-then-go", world: "Master Trails", title: "Check, Then Go", concept: "Two questions",
    instruction: "Check ahead to move and check right to turn.",
    board: { rows: ["#####", "#...#", "###.#", "###.#", "#####"], start: { x: 1, y: 1, facing: "east" }, goal: { x: 3, y: 3 } },
    toolbox: [M, R, UNTIL, AHEAD, RIGHT], requiredOps: ["repeatUntilGoal", "ifPath"], requiredMessage: "Use Until Star with the orange questions.",
    maxPlacedBlocks: 12, maxDepth: 3, scoring: { threeStarMaxBlocks: 5, twoStarMaxBlocks: 8 },
    hints: ["One question moves Pip; the other turns Pip.", "Inside Until Star: If Ahead Move, then If Right Turn right.", "Want to load the two checks?"],
    reference: [{ until: [{ if: "ahead", body: ["M"] }, { if: "right", body: ["R"] }] }],
  }),
  level({
    id: "l19-buggy-detective", world: "Master Trails", title: "Buggy Detective", concept: "Fix smart code",
    instruction: "The smart loop forgot one important block.", startMessage: "Run the smart loop and find what is missing.",
    board: { rows: ["#######", "#####.#", "#####.#", "###...#", "###.###", "#...###", "#######"], start: { x: 1, y: 5, facing: "east" }, goal: { x: 5, y: 1 } },
    toolbox: [M, L, R, UNTIL, LEFT, RIGHT], requiredOps: ["repeatUntilGoal", "ifPath"], requiredMessage: "Keep Until Star and the orange If Path blocks.",
    maxPlacedBlocks: 14, maxDepth: 3, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 10 },
    hints: ["The loop can turn, but can Pip move?", "Add Move inside Until Star, after both questions.", "Want to load the fixed detective code?"],
    starter: [{ until: [{ if: "left", body: ["L"] }, { if: "right", body: ["R"] }] }],
    reference: [{ until: [{ if: "left", body: ["L"] }, { if: "right", body: ["R"] }, "M"] }],
  }),
  level({
    id: "l20-star-summit", world: "Master Trails", title: "Star Summit", concept: "Grand finale",
    instruction: "Use your smart loop to climb the long trail!",
    board: { rows: ["#########", "####.####", "####...##", "######.##", "######.##", "###....##", "###.#####", "#...#####", "#########"], start: { x: 1, y: 7, facing: "east" }, goal: { x: 4, y: 1 } },
    toolbox: [M, L, R, UNTIL, LEFT, RIGHT], requiredOps: ["repeatUntilGoal", "ifPath"], requiredMessage: "Use your Until Star detective loop for the finale.",
    maxPlacedBlocks: 14, maxDepth: 3, scoring: { threeStarMaxBlocks: 6, twoStarMaxBlocks: 10 },
    hints: ["The same smart code can solve a brand-new path.", "Inside Until Star: check left, check right, then move.", "Want to load the summit code?"],
    reference: [{ until: [{ if: "left", body: ["L"] }, { if: "right", body: ["R"] }, "M"] }],
  }),
];

export function freshProgram(source) {
  return JSON.parse(JSON.stringify(source));
}

import { COMMANDS, LEVELS, freshProgram } from "./game-data.mjs";
import { executeProgram, scoreProgram, validateProgram } from "./engine.mjs";
import {
  cloneProgram,
  containsBlock,
  deleteBlock,
  findBlock,
  insertBlock,
  moveBlock,
  nodeCount,
  updateBlock,
} from "./editor.mjs";
import {
  createDefaultState,
  isLevelUnlocked,
  loadGameState,
  resetGameState,
  saveGameState,
} from "./storage.mjs";

const $ = (selector) => document.querySelector(selector);
const elements = {
  levelButton: $("#level-button"),
  levelSelect: $("#level-select"),
  readButton: $("#read-button"),
  concept: $("#concept-label"),
  title: $("#mission-title"),
  instruction: $("#mission-instruction"),
  hintButton: $("#hint-button"),
  hintPanel: $("#hint-panel"),
  hintText: $("#hint-text"),
  showAnswer: $("#show-answer-button"),
  closeHint: $("#close-hint-button"),
  board: $("#board"),
  boardDescription: $("#board-description"),
  message: $("#game-message"),
  attemptBadge: $("#attempt-badge"),
  blockCount: $("#block-count"),
  saveStatus: $("#save-status"),
  targetBanner: $("#target-banner"),
  targetLabel: $("#target-label"),
  targetMain: $("#target-main-button"),
  programList: $("#program-list"),
  emptyStep: $("#empty-step"),
  tray: $("#block-tray"),
  undo: $("#undo-button"),
  clear: $("#clear-button"),
  run: $("#run-button"),
  levelDialog: $("#level-dialog"),
  levelGrid: $("#level-grid"),
  dialogClose: $(".dialog-close"),
  resetProgress: $("#reset-progress-button"),
  successDialog: $("#success-dialog"),
  successTitle: $("#success-title"),
  successCopy: $("#success-copy"),
  successStars: $("#success-stars"),
  starNote: $("#star-note"),
  replay: $("#replay-button"),
  next: $("#next-button"),
  confirmDialog: $("#confirm-dialog"),
  confirmCancel: $(".confirm-cancel"),
  confirmClear: $("#confirm-clear-button"),
  resetDialog: $("#reset-dialog"),
  resetCancel: $(".reset-cancel"),
  confirmReset: $("#confirm-reset-button"),
};

const storage = (() => {
  try { return window.localStorage; } catch { return null; }
})();
const loaded = loadGameState(storage, LEVELS);
let gameState = loaded.state;
let storageWritable = loaded.writable;
let levelIndex = Math.max(0, LEVELS.findIndex((level) => level.id === gameState.activeLevelId));
if (!isLevelUnlocked(LEVELS, gameState, levelIndex)) levelIndex = 0;
let program = freshProgram(gameState.levels[LEVELS[levelIndex].id].draftProgram);
let worldState = { ...LEVELS[levelIndex].board.start };
let undoStack = [];
let activeContainerId = null;
let activeBlockId = null;
let hintStep = -1;
let attempts = 0;
let running = false;
let runToken = 0;
let successTimer;
let reading = null;
let idCounter = 0;
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function currentLevel() { return LEVELS[levelIndex]; }

function nextId() {
  idCounter += 1;
  if (window.crypto?.randomUUID) return `b-${window.crypto.randomUUID()}`;
  return `b-${Date.now().toString(36)}-${idCounter}`;
}

function blockDescriptor(block) {
  if (block.op === "turn") return COMMANDS[`turn-${block.direction}`];
  if (block.op === "ifPath") return COMMANDS[`ifPath-${block.direction}`];
  return COMMANDS[block.op];
}

function blockName(block) {
  if (block.op === "repeat") return `Repeat ${block.count} times`;
  if (block.op === "repeatUntilGoal") return "Repeat until star";
  if (block.op === "ifPath") return `If path ${block.direction}`;
  return blockDescriptor(block)?.label ?? "Code block";
}

function makeBlock(item) {
  if (item.op === "move") return { id: nextId(), op: "move" };
  if (item.op === "turn") return { id: nextId(), op: "turn", direction: item.direction };
  if (item.op === "repeat") return { id: nextId(), op: "repeat", count: item.count, body: [] };
  if (item.op === "repeatUntilGoal") return { id: nextId(), op: "repeatUntilGoal", body: [] };
  return { id: nextId(), op: "ifPath", direction: item.direction, body: [] };
}

function isContainer(block) { return Array.isArray(block.body); }

// Re-read before each change so a tab only updates the field it edited.
// A reset in another tab invalidates this session's old drafts and scores.
function refreshProgress() {
  if (!storageWritable) return;
  const latest = loadGameState(storage, LEVELS);
  if (!latest.writable || latest.state.resetId !== gameState.resetId) {
    storageWritable = false;
    elements.saveStatus.textContent = "Saved for this tab";
    return;
  }
  gameState = latest.state;
}

function saveProgress() {
  gameState.activeLevelId = currentLevel().id;
  if (storageWritable && !saveGameState(storage, gameState)) {
    storageWritable = false;
    elements.saveStatus.textContent = "Saved for this tab";
  }
}

function saveDraft() {
  refreshProgress();
  gameState.levels[currentLevel().id].draftProgram = cloneProgram(program);
  saveProgress();
}

function cancelSuccess() {
  window.clearTimeout(successTimer);
}

function setMessage(text, kind = "") {
  elements.message.textContent = text;
  elements.message.className = `game-message ${kind}`.trim();
}

function resetWorld(message = "Build a path, then watch your code run.") {
  worldState = { ...currentLevel().board.start };
  activeBlockId = null;
  elements.attemptBadge.textContent = "Ready!";
  setMessage(message);
  renderBoard();
  renderProgram();
}

function boardPathDescription(level) {
  const open = [];
  level.board.rows.forEach((row, y) => {
    [...row].forEach((cell, x) => {
      if (cell === ".") open.push(`row ${y + 1}, column ${x + 1}`);
    });
  });
  return open.join("; ");
}

function renderBoard({ bonk = false } = {}) {
  const level = currentLevel();
  const rows = level.board.rows.length;
  const columns = level.board.rows[0].length;
  elements.board.replaceChildren();
  elements.board.style.setProperty("--cols", columns);
  elements.board.style.setProperty("--rows", rows);

  level.board.rows.forEach((row, y) => {
    [...row].forEach((kind, x) => {
      const cell = document.createElement("span");
      const isStart = x === level.board.start.x && y === level.board.start.y;
      const isGoal = x === level.board.goal.x && y === level.board.goal.y;
      cell.className = `cell ${kind === "." ? "path" : "wall"}${isStart ? " start-cell" : ""}${isGoal ? " goal-cell" : ""}`;
      cell.setAttribute("aria-hidden", "true");
      cell.style.gridColumn = x + 1;
      cell.style.gridRow = y + 1;
      elements.board.append(cell);
    });
  });

  const goal = document.createElement("span");
  goal.className = "goal";
  goal.textContent = "⭐";
  goal.setAttribute("aria-hidden", "true");
  goal.style.setProperty("--goal-x", level.board.goal.x + 1);
  goal.style.setProperty("--goal-y", level.board.goal.y + 1);
  elements.board.append(goal);

  const start = document.createElement("span");
  start.className = "start-marker";
  start.textContent = "GO";
  start.setAttribute("aria-hidden", "true");
  start.style.setProperty("--start-x", level.board.start.x + 1);
  start.style.setProperty("--start-y", level.board.start.y + 1);
  elements.board.append(start);

  const avatar = document.createElement("span");
  avatar.className = `avatar${bonk ? " bonk" : ""}`;
  avatar.setAttribute("aria-hidden", "true");
  avatar.style.setProperty("--avatar-x", worldState.x + 1);
  avatar.style.setProperty("--avatar-y", worldState.y + 1);
  const angles = { east: "0deg", south: "90deg", west: "180deg", north: "270deg" };
  avatar.style.setProperty("--facing-angle", angles[worldState.facing]);
  avatar.innerHTML = "🤖<span class=\"direction-arrow\">➜</span>";
  elements.board.append(avatar);

  elements.boardDescription.textContent = `Pip is at row ${worldState.y + 1}, column ${worldState.x + 1}, facing ${worldState.facing}. The star is at row ${level.board.goal.y + 1}, column ${level.board.goal.x + 1}. Open path squares: ${boardPathDescription(level)}.`;
}

function createActionButton(label, symbol, onClick, disabled, focusKey) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `block-action${label === "Delete block" ? " delete" : ""}`;
  button.textContent = symbol;
  button.setAttribute("aria-label", label);
  button.title = label;
  button.disabled = disabled || running;
  button.dataset.focusKey = focusKey;
  button.addEventListener("click", onClick);
  return button;
}

function focusAfterRender(focusKey) {
  requestAnimationFrame(() => {
    const target = [...document.querySelectorAll("[data-focus-key]")].find((element) => element.dataset.focusKey === focusKey);
    (target ?? elements.tray.querySelector("button"))?.focus();
  });
}

function commitMutation(nextProgram, options = {}) {
  if (running) return;
  cancelSuccess();
  undoStack.push(cloneProgram(program));
  if (undoStack.length > 30) undoStack.shift();
  program = nextProgram;
  if (activeContainerId && !containsBlock(program, activeContainerId)) activeContainerId = options.parentId ?? null;
  saveDraft();
  worldState = { ...currentLevel().board.start };
  activeBlockId = null;
  elements.attemptBadge.textContent = "Ready!";
  setMessage(options.message ?? "Nice building! Run your code when you’re ready.");
  renderBoard();
  renderProgram();
  renderControls();
}

function renderBlockList(blocks, list, depth = 1) {
  blocks.forEach((block, index) => {
    const item = document.createElement("li");
    item.className = "program-item";
    const wrapper = document.createElement("div");
    const descriptor = blockDescriptor(block);
    wrapper.className = `code-block ${descriptor?.className ?? ""}${block.id === activeBlockId ? " active-step" : ""}${block.id === activeContainerId ? " active-target" : ""}`;
    wrapper.dataset.blockId = block.id;

    const top = document.createElement("div");
    top.className = "block-top";
    const icon = document.createElement("span");
    icon.className = "block-icon";
    icon.textContent = descriptor?.icon ?? "•";
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.className = "block-label";
    label.textContent = blockName(block);
    const actions = document.createElement("span");
    actions.className = "block-actions";
    actions.append(
      createActionButton(`Move ${blockName(block)} earlier`, "↑", () => {
        const result = moveBlock(program, block.id, "up");
        if (result.ok) {
          commitMutation(result.program);
          focusAfterRender(`${block.id}-up`);
        }
      }, index === 0, `${block.id}-up`),
      createActionButton(`Move ${blockName(block)} later`, "↓", () => {
        const result = moveBlock(program, block.id, "down");
        if (result.ok) {
          commitMutation(result.program);
          focusAfterRender(`${block.id}-down`);
        }
      }, index === blocks.length - 1, `${block.id}-down`),
      createActionButton(`Delete block: ${blockName(block)}`, "×", () => {
        const result = deleteBlock(program, block.id);
        if (result.ok) {
          commitMutation(result.program, { parentId: result.parentId, message: "Block removed. Undo can bring it back." });
          focusAfterRender("first-tray");
        }
      }, false, `${block.id}-delete`),
    );
    top.append(icon, label, actions);
    wrapper.append(top);

    if (block.op === "repeat") {
      const countControls = document.createElement("div");
      countControls.className = "count-controls";
      countControls.setAttribute("aria-label", "Choose repeat count");
      currentLevel().repeatCounts.forEach((count) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `count-chip${count === block.count ? " selected" : ""}`;
        chip.textContent = `${count}×`;
        chip.setAttribute("aria-label", `Repeat ${count} times`);
        chip.disabled = running;
        chip.addEventListener("click", () => {
          const result = updateBlock(program, block.id, { count });
          if (result.ok) commitMutation(result.program, { message: `This loop will repeat ${count} times.` });
        });
        countControls.append(chip);
      });
      wrapper.append(countControls);
    }

    if (isContainer(block)) {
      const body = document.createElement("div");
      body.className = "block-body";
      const nested = document.createElement("ol");
      nested.className = "nested-list";
      nested.setAttribute("aria-label", `Blocks inside ${blockName(block)}`);
      renderBlockList(block.body, nested, depth + 1);
      const inside = document.createElement("button");
      inside.type = "button";
      inside.className = "inside-button";
      inside.textContent = activeContainerId === block.id ? `Adding inside ${blockName(block)}` : `Add inside ${blockName(block)}`;
      inside.disabled = running || depth >= currentLevel().maxDepth;
      inside.addEventListener("click", () => {
        activeContainerId = block.id;
        renderProgram();
        elements.tray.querySelector("button")?.focus();
      });
      body.append(nested, inside);
      wrapper.append(body);
    }

    item.append(wrapper);
    list.append(item);
  });
}

function renderProgram() {
  elements.programList.replaceChildren();
  renderBlockList(program.blocks, elements.programList);
  const count = nodeCount(program);
  elements.blockCount.textContent = `${count} / ${currentLevel().maxPlacedBlocks} blocks`;
  elements.emptyStep.disabled = running;
  elements.targetBanner.hidden = !activeContainerId;
  if (activeContainerId) {
    const target = findBlock(program.blocks, activeContainerId);
    if (target) elements.targetLabel.textContent = `Adding inside ${blockName(target)}`;
  }
}

function addToolboxBlock(item, button) {
  const block = makeBlock(item);
  const result = insertBlock(program, activeContainerId, block, {
    maxBlocks: currentLevel().maxPlacedBlocks,
    maxDepth: currentLevel().maxDepth,
  });
  if (!result.ok) {
    setMessage(result.reason === "block-limit" ? "That’s all the blocks for this trail. Try Undo or Clear." : "That block needs to go back in the main code.", "problem");
    return;
  }
  commitMutation(result.program, { message: `${blockName(block)} added.` });
  if (isContainer(block)) {
    activeContainerId = block.id;
    renderProgram();
  }
  button.focus();
}

function renderTray() {
  elements.tray.replaceChildren();
  currentLevel().toolbox.forEach((item, index) => {
    const descriptor = COMMANDS[item.key];
    const button = document.createElement("button");
    button.type = "button";
    button.className = `tray-block ${descriptor.className}`;
    button.dataset.focusKey = index === 0 ? "first-tray" : `tray-${index}`;
    button.disabled = running || nodeCount(program) >= currentLevel().maxPlacedBlocks;
    const icon = document.createElement("span");
    icon.className = "block-icon";
    icon.textContent = descriptor.icon;
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = item.op === "repeat" ? `Repeat ${item.count}` : descriptor.label;
    button.append(icon, label);
    button.addEventListener("click", () => addToolboxBlock(item, button));
    elements.tray.append(button);
  });
}

function renderControls() {
  elements.showAnswer.disabled = running;
  elements.undo.disabled = running || !undoStack.length;
  elements.clear.disabled = running || nodeCount(program) === 0;
  elements.run.classList.toggle("running", running);
  elements.run.textContent = running ? "■ Stop" : "▶ Run code";
  elements.run.setAttribute("aria-label", running ? "Stop running code" : "Run code");
  elements.tray.querySelectorAll("button").forEach((button) => {
    button.disabled = running || nodeCount(program) >= currentLevel().maxPlacedBlocks;
  });
}

function renderMission() {
  const level = currentLevel();
  elements.levelButton.textContent = "🗺️ Map";
  elements.levelButton.setAttribute("aria-label", "Open the trail map. Current trail " + (levelIndex + 1) + " of " + LEVELS.length + ".");
  elements.concept.textContent = level.concept;
  elements.title.textContent = level.title;
  elements.instruction.textContent = level.instruction;
  document.title = `${level.title} — Code Quest`;
}

function renderLevels() {
  elements.levelGrid.replaceChildren();
  elements.levelSelect.replaceChildren();
  let activeWorld = null;
  LEVELS.forEach((level, index) => {
    if (level.world !== activeWorld) {
      activeWorld = level.world;
      const heading = document.createElement("h3");
      heading.className = "world-heading";
      heading.textContent = level.world;
      elements.levelGrid.append(heading);
    }

    const progress = gameState.levels[level.id];
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = String(index + 1) + " · " + level.title + (progress.completed ? " ✓" : "");
    elements.levelSelect.append(option);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "level-choice" + (index === levelIndex ? " current" : "");
    const number = document.createElement("span");
    number.className = "level-number";
    number.textContent = progress.completed ? "✓" : String(index + 1);
    number.setAttribute("aria-hidden", "true");
    const copy = document.createElement("span");
    const title = document.createElement("strong");
    title.className = "level-title";
    title.textContent = level.title;
    const stars = document.createElement("span");
    stars.className = "level-stars";
    stars.textContent = progress.completed ? "★".repeat(progress.bestStars) + "☆".repeat(3 - progress.bestStars) : level.concept;
    copy.append(title, stars);
    button.append(number, copy);
    button.setAttribute("aria-label", level.title + ". " + (progress.completed ? String(progress.bestStars) + " of 3 stars" : "Not completed. Open for play."));
    button.addEventListener("click", () => {
      elements.levelDialog.close();
      loadLevel(index);
    });
    elements.levelGrid.append(button);
  });
  elements.levelSelect.value = String(levelIndex);
}

function renderAll() {
  renderMission();
  renderBoard();
  renderProgram();
  renderTray();
  renderControls();
  renderLevels();
  elements.saveStatus.textContent = storageWritable ? "Saved on this device" : "Saved for this tab";
}

function loadLevel(index, { reset = false } = {}) {
  if (!isLevelUnlocked(LEVELS, gameState, index)) return;
  cancelSuccess();
  stopReading();
  stopRun(false);
  if (!reset) refreshProgress();
  elements.attemptBadge.textContent = "Ready!";
  levelIndex = index;
  const level = currentLevel();
  gameState.activeLevelId = level.id;
  program = freshProgram(gameState.levels[level.id].draftProgram);
  worldState = { ...level.board.start };
  undoStack = [];
  activeContainerId = null;
  activeBlockId = null;
  hintStep = -1;
  attempts = 0;
  elements.hintPanel.hidden = true;
  saveProgress();
  renderAll();
  setMessage(level.startMessage ?? "Build a path, then watch your code run.");
  window.scrollTo({ top: 0, behavior: prefersReducedMotion.matches ? "auto" : "smooth" });
}

function friendlyError(result) {
  if (result.outcome === "wall") return "Bonk! A hedge blocked Pip. Watch the glowing block and try a turn.";
  if (result.outcome === "program-ended") return "So close! Pip needs another block to reach the star.";
  if (result.outcome === "invalid-program") return result.error ?? "A loop needs a block inside it.";
  return "That code kept going too long. Try Stop, then make the loop move Pip.";
}

function waitForStep(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
}

async function runProgram() {
  if (running) {
    stopRun(true);
    return;
  }
  const level = currentLevel();
  cancelSuccess();
  const snapshot = cloneProgram(program);
  const result = executeProgram(snapshot, level);
  if (result.outcome === "invalid-program") {
    attempts += 1;
    setMessage(friendlyError(result), "problem");
    elements.attemptBadge.textContent = "Almost!";
    if (attempts >= 2) showHint(0);
    return;
  }

  runToken += 1;
  const token = runToken;
  running = true;
  worldState = { ...level.board.start };
  activeBlockId = null;
  elements.attemptBadge.textContent = "Running…";
  setMessage("Watch your code glow as Pip follows it.");
  renderBoard();
  renderProgram();
  renderTray();
  renderControls();

  const delay = prefersReducedMotion.matches ? 25 : 390;
  const events = result.trace.filter((event) => ["move", "turn", "condition", "loop", "until", "stalled"].includes(event.kind));
  for (const event of events) {
    if (token !== runToken) return;
    activeBlockId = event.blockId;
    if (event.after) worldState = { ...event.after };
    if (event.kind === "loop") setMessage(`Loop ${event.iteration} of ${event.count}.`);
    if (event.kind === "until") setMessage(`Checking for the star… loop ${event.iteration}.`);
    if (event.kind === "condition") setMessage(event.result ? "Yes — there is a path!" : "No path there, so Pip skips that block.");
    renderBoard({ bonk: event.result === "wall" });
    renderProgram();
    await waitForStep(delay);
  }
  if (token !== runToken) return;

  running = false;
  renderProgram();
  renderTray();
  renderControls();
  if (result.outcome === "goal") finishLevel(result, snapshot);
  else {
    attempts += 1;
    elements.attemptBadge.textContent = "Try again";
    setMessage(friendlyError(result), "problem");
    if (attempts >= 2) showHint(Math.min(attempts - 2, 1));
  }
}

function stopRun(withMessage) {
  if (!running && !withMessage) return;
  runToken += 1;
  running = false;
  worldState = { ...currentLevel().board.start };
  activeBlockId = null;
  elements.attemptBadge.textContent = "Stopped";
  if (withMessage) setMessage("Stopped. Your code is safe — change a block and try again.");
  renderBoard();
  renderProgram();
  renderTray();
  renderControls();
}

function finishLevel(result, snapshot) {
  const level = currentLevel();
  refreshProgress();
  const progress = gameState.levels[level.id];
  const stars = scoreProgram(snapshot, level);
  progress.completed = true;
  progress.bestStars = Math.max(progress.bestStars, stars);
  progress.bestBlockCount = progress.bestBlockCount === null ? nodeCount(program) : Math.min(progress.bestBlockCount, nodeCount(snapshot));
  progress.completedAt = new Date().toISOString();
  saveProgress();
  elements.attemptBadge.textContent = "Made it!";
  setMessage("Level complete — nice coding!", "success");
  renderLevels();

  const best = progress.bestStars;
  elements.successTitle.textContent = level.id === "l05-fix-pip" ? "You fixed it!" : (levelIndex === LEVELS.length - 1 ? "Code Quest complete!" : "You coded it!");
  elements.successCopy.textContent = levelIndex === LEVELS.length - 1 ? "Pip followed your smart path all the way home." : "Pip reached the star in " + result.primitiveActions + " moves and turns.";
  elements.successStars.innerHTML = `${"★".repeat(best)}<span class="empty-star">${"★".repeat(3 - best)}</span>`;
  elements.successStars.setAttribute("aria-label", `${best} of 3 stars`);
  elements.starNote.textContent = best === 3 ? "A super-short solution!" : "Trail complete! Replay anytime to try shorter code.";
  elements.next.textContent = levelIndex === LEVELS.length - 1 ? "See all trails" : "Next trail →";
  successTimer = window.setTimeout(() => elements.successDialog.showModal(), prefersReducedMotion.matches ? 0 : 320);
}

function showHint(step = hintStep + 1) {
  hintStep = Math.min(currentLevel().hints.length - 1, Math.max(0, step));
  elements.hintText.textContent = currentLevel().hints[hintStep];
  elements.showAnswer.hidden = hintStep < currentLevel().hints.length - 1;
  elements.hintPanel.hidden = false;
}

function closeOnBackdrop(dialog) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

elements.hintButton.addEventListener("click", () => showHint());
elements.closeHint.addEventListener("click", () => {
  elements.hintPanel.hidden = true;
  elements.hintButton.focus();
});
elements.showAnswer.addEventListener("click", () => {
  if (running) return;
  commitMutation(freshProgram(currentLevel().referenceProgram), { message: "Here’s code to try. Press Run and watch it!" });
  activeContainerId = null;
  renderProgram();
  elements.showAnswer.focus();
});
elements.emptyStep.addEventListener("click", () => elements.tray.querySelector("button")?.focus());
elements.targetMain.addEventListener("click", () => {
  activeContainerId = null;
  renderProgram();
  elements.tray.querySelector("button")?.focus();
});
elements.undo.addEventListener("click", () => {
  if (!undoStack.length || running) return;
  const previous = undoStack.pop();
  program = previous;
  if (activeContainerId && !containsBlock(program, activeContainerId)) activeContainerId = null;
  cancelSuccess();
  saveDraft();
  resetWorld("Undo worked. Your last change is back.");
  renderTray();
  renderControls();
});
elements.clear.addEventListener("click", () => elements.confirmDialog.showModal());
elements.confirmCancel.addEventListener("click", () => elements.confirmDialog.close());
elements.confirmClear.addEventListener("click", () => {
  elements.confirmDialog.close();
  commitMutation({ version: 1, blocks: [] }, { message: "A fresh start! Undo can bring your code back." });
  activeContainerId = null;
  renderProgram();
  renderTray();
});
elements.run.addEventListener("click", runProgram);
elements.levelButton.addEventListener("click", () => {
  cancelSuccess();
  renderLevels();
  elements.levelDialog.showModal();
});
elements.levelSelect.addEventListener("change", () => {
  loadLevel(Number(elements.levelSelect.value));
});
elements.dialogClose.addEventListener("click", () => elements.levelDialog.close());
elements.resetProgress.addEventListener("click", () => {
  elements.levelDialog.close();
  elements.resetDialog.showModal();
});
elements.resetCancel.addEventListener("click", () => elements.resetDialog.close());
elements.confirmReset.addEventListener("click", () => {
  resetGameState(storage);
  gameState = createDefaultState(LEVELS);
  gameState.resetId = nextId();
  storageWritable = Boolean(storage);
  elements.resetDialog.close();
  loadLevel(0, { reset: true });
});
elements.replay.addEventListener("click", () => {
  elements.successDialog.close();
  resetWorld("Ready to try this trail again!");
  elements.run.focus();
});
elements.next.addEventListener("click", () => {
  elements.successDialog.close();
  if (levelIndex < LEVELS.length - 1) loadLevel(levelIndex + 1);
  else {
    renderLevels();
    elements.levelDialog.showModal();
  }
});

function resetReadButton() {
  reading = null;
  elements.readButton.innerHTML = "🔊 <span>Read</span>";
  elements.readButton.setAttribute("aria-label", "Read the mission aloud");
}

function stopReading() {
  if (!reading) return;
  resetReadButton();
  window.speechSynthesis.cancel();
}

elements.readButton.addEventListener("click", () => {
  if (!("speechSynthesis" in window)) {
    setMessage("Read aloud is not available in this browser. The mission is written above.", "problem");
    return;
  }
  if (reading) {
    stopReading();
    return;
  }
  const text = `${currentLevel().title}. ${currentLevel().instruction}${elements.hintPanel.hidden ? "" : ` Clue: ${elements.hintText.textContent}`}`;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = .86;
  utterance.pitch = 1.08;
  reading = utterance;
  utterance.onend = utterance.onerror = () => {
    if (reading === utterance) resetReadButton();
  };
  elements.readButton.innerHTML = "■ <span>Stop</span>";
  elements.readButton.setAttribute("aria-label", "Stop reading the mission");
  window.speechSynthesis.speak(utterance);
});

[elements.levelDialog, elements.successDialog, elements.confirmDialog, elements.resetDialog].forEach(closeOnBackdrop);
renderAll();
if (loaded.warning) setMessage(loaded.warning, "problem");

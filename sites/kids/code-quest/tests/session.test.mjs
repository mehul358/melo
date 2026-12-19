import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../game-data.mjs";
import { STORAGE_KEY, createDefaultState } from "../storage.mjs";

// Exercise the real event handlers without a browser, network, or wall-clock waits.
class Element {
  children = [];
  style = { setProperty() {} };
  dataset = {};
  classList = { toggle() {} };
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren() { this.children = []; }
  setAttribute(key, value) { this[key] = value; }
  addEventListener(type, handler) { this[type] = handler; }
  querySelectorAll() { return this.children; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  focus() {}
  find(text) {
    if (this.textContent === text) return this;
    for (const child of this.children) {
      const match = child.find(text);
      if (match) return match;
    }
  }
}

let session = 0;
async function start() {
  const nodes = new Map();
  const timers = new Map();
  const data = new Map();
  const select = (key) => {
    if (!nodes.has(key)) nodes.set(key, new Element());
    return nodes.get(key);
  };
  globalThis.document = Object.assign(new Element(), {
    querySelector: select, createElement: () => new Element(),
  });
  globalThis.SpeechSynthesisUtterance = class {};
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    scrollTo() {},
    localStorage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: (key) => data.delete(key),
    },
    speechSynthesis: {
      speak(item) { this.current = item; },
      cancel() { this.current = null; },
    },
    setTimeout(callback, delay) {
      if (delay === 320) timers.set(callback, callback);
      else queueMicrotask(callback);
      return callback;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  await import(`../app.js?session=${++session}`);
  return {
    select,
    go(index) {
      select("#level-select").value = String(index);
      select("#level-select").change();
    },
    read: () => JSON.parse(data.get(STORAGE_KEY)),
    write: (state) => data.set(STORAGE_KEY, JSON.stringify(state)),
    flush: () => timers.forEach((callback) => callback()),
  };
}

test("Loop Tune-Up can be corrected immediately after a failed run", async () => {
  const { select, go, read } = await start();
  go(11);
  const answer = select("#show-answer-button");
  const chip = () => select("#program-list").find("4×");
  const run = select("#run-button").click();
  assert.equal(chip().disabled, true);
  assert.equal(answer.disabled, true);
  answer.click(); // Even a queued handler cannot replace the running code.
  await run;
  assert.equal(read().levels[LEVELS[11].id].draftProgram.blocks[0].count, 3);
  assert.equal(chip().disabled, false);
  assert.equal(answer.disabled, false);
  chip().click();
  await select("#run-button").click();
  assert.equal(read().levels[LEVELS[11].id].completed, true);
});

test("completion scores the run and retains another tab's newer draft and stars", async () => {
  const { select, read, write, go } = await start();
  select("#show-answer-button").click();
  const run = select("#run-button").click();
  const other = read();
  const first = LEVELS[0].id;
  const second = LEVELS[1].id;
  other.levels[first].draftProgram.blocks = [];
  Object.assign(other.levels[second], { completed: true, bestStars: 3 });
  write(other);
  await run;
  assert.equal(read().levels[first].bestBlockCount, 1);
  assert.deepEqual(read().levels[first].draftProgram.blocks, []);
  go(11);
  select("#program-list").find("4×").click();
  assert.equal(read().levels[second].bestStars, 3);
  const newer = read();
  newer.activeLevelId = second;
  write(newer);
  document.visibilityState = "hidden";
  document.visibilitychange?.();
  assert.equal(read().activeLevelId, second);
});

test("an old tab cannot repopulate progress after another tab resets", async () => {
  const { select, write, read } = await start();
  const reset = { ...createDefaultState(LEVELS), resetId: "new-session" };
  write(reset);
  select("#show-answer-button").click();
  assert.deepEqual(read(), reset);
  assert.equal(select("#save-status").textContent, "Saved for this tab");
});

test("navigation clears pending success, badge and speech without stale callbacks", async () => {
  const { select, go, flush } = await start();
  select("#show-answer-button").click();
  await select("#run-button").click();
  const button = select("#read-button");
  button.click();
  const old = window.speechSynthesis.current;
  go(1);
  flush();
  assert.ok(!select("#success-dialog").open);
  assert.equal(select("#attempt-badge").textContent, "Ready!");
  assert.equal(window.speechSynthesis.current, null);
  button.click();
  old.onend();
  assert.equal(button["aria-label"], "Stop reading the mission");
});

test("Stop cancels scoring and a local reset permits fresh saves", async () => {
  const { select, read } = await start();
  select("#show-answer-button").click();
  const run = select("#run-button").click();
  await select("#run-button").click();
  await run;
  assert.equal(read().levels[LEVELS[0].id].completed, false);
  assert.equal(select("#show-answer-button").disabled, false);
  select("#confirm-reset-button").click();
  assert.ok(read().resetId);
  assert.deepEqual(read().levels[LEVELS[0].id].draftProgram.blocks, []);
  select("#show-answer-button").click();
  await select("#run-button").click();
  assert.equal(read().levels[LEVELS[0].id].completed, true);
});

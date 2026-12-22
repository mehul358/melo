import test from "node:test";
import assert from "node:assert/strict";
import { LEVELS } from "../game-data.mjs";
import {
  BACKUP_KEY,
  STORAGE_KEY,
  createDefaultState,
  isLevelUnlocked,
  loadGameState,
  saveGameState,
} from "../storage.mjs";

class FakeStorage {
  constructor() { this.values = new Map(); }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test("empty storage starts a private local adventure", () => {
  const loaded = loadGameState(new FakeStorage(), LEVELS);
  assert.equal(loaded.state.activeLevelId, LEVELS[0].id);
  assert.equal(loaded.writable, true);
  assert.equal(isLevelUnlocked(LEVELS, loaded.state, 0), true);
  assert.equal(isLevelUnlocked(LEVELS, loaded.state, 1), true);
});

test("progress and drafts survive a round trip", () => {
  const storage = new FakeStorage();
  const state = createDefaultState(LEVELS);
  state.levels[LEVELS[0].id].completed = true;
  state.levels[LEVELS[0].id].bestStars = 3;
  state.levels[LEVELS[0].id].draftProgram = LEVELS[0].referenceProgram;
  assert.equal(saveGameState(storage, state, () => "2026-09-06T12:00:00.000Z"), true);
  const loaded = loadGameState(storage, LEVELS);
  assert.equal(loaded.state.levels[LEVELS[0].id].bestStars, 3);
  assert.equal(loaded.state.levels[LEVELS[0].id].draftProgram.blocks.length, 1);
  assert.equal(isLevelUnlocked(LEVELS, loaded.state, 1), true);
});

test("corrupted primary data recovers a valid backup", () => {
  const storage = new FakeStorage();
  const state = createDefaultState(LEVELS);
  state.levels[LEVELS[0].id].completed = true;
  storage.setItem(BACKUP_KEY, JSON.stringify(state));
  storage.setItem(STORAGE_KEY, "{bad json");
  const loaded = loadGameState(storage, LEVELS);
  assert.equal(loaded.state.levels[LEVELS[0].id].completed, true);
  assert.match(loaded.warning, /recovered/i);
});

test("a future schema is preserved and not made writable", () => {
  const storage = new FakeStorage();
  storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 99, levels: {} }));
  const loaded = loadGameState(storage, LEVELS);
  assert.equal(loaded.writable, false);
  assert.match(loaded.warning, /newer version/i);
});

test("storage failures keep a playable in-memory state", () => {
  const broken = { getItem() { throw new Error("private mode"); } };
  const loaded = loadGameState(broken, LEVELS);
  assert.equal(loaded.writable, false);
  assert.equal(loaded.state.levels[LEVELS[0].id].completed, false);
});

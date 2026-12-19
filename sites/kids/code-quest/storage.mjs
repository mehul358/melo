import { freshProgram } from "./game-data.mjs";
import { sanitizeProgram } from "./editor.mjs";

export const STORAGE_KEY = "melo:kids:code-quest";
export const BACKUP_KEY = `${STORAGE_KEY}:backup`;
export const SCHEMA_VERSION = 1;

export function createDefaultState(levels) {
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: null,
    activeLevelId: levels[0].id,
    levels: Object.fromEntries(levels.map((level) => [
      level.id,
      {
        revision: level.revision,
        completed: false,
        bestStars: 0,
        bestBlockCount: null,
        draftProgram: freshProgram(level.starterProgram),
        completedAt: null,
      },
    ])),
  };
}

function parseStored(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function normalizeState(candidate, levels) {
  const base = createDefaultState(levels);
  if (!candidate || candidate.schemaVersion !== SCHEMA_VERSION || typeof candidate.levels !== "object") return null;

  for (const level of levels) {
    const saved = candidate.levels[level.id];
    if (!saved || typeof saved !== "object") continue;
    const completion = Boolean(saved.completed);
    const stars = Number.isInteger(saved.bestStars) ? Math.min(3, Math.max(completion ? 1 : 0, saved.bestStars)) : (completion ? 1 : 0);
    const draft = saved.revision === level.revision ? sanitizeProgram(saved.draftProgram) : null;
    base.levels[level.id] = {
      revision: level.revision,
      completed: completion,
      bestStars: stars,
      bestBlockCount: Number.isInteger(saved.bestBlockCount) && saved.bestBlockCount >= 0 ? saved.bestBlockCount : null,
      draftProgram: draft ?? freshProgram(level.starterProgram),
      completedAt: typeof saved.completedAt === "string" ? saved.completedAt : null,
    };
  }

  if (levels.some((level) => level.id === candidate.activeLevelId)) base.activeLevelId = candidate.activeLevelId;
  if (typeof candidate.resetId === "string") base.resetId = candidate.resetId;
  base.updatedAt = typeof candidate.updatedAt === "string" ? candidate.updatedAt : null;
  return base;
}

export function loadGameState(storage, levels) {
  const fallback = createDefaultState(levels);
  if (!storage) return { state: fallback, writable: false, warning: "Progress will stay here until this tab closes." };
  try {
    const primaryRaw = storage.getItem(STORAGE_KEY);
    const primary = parseStored(primaryRaw);
    if (primary?.schemaVersion > SCHEMA_VERSION) {
      return {
        state: fallback,
        writable: false,
        warning: "This saved adventure is from a newer version, so it was left untouched.",
      };
    }
    const normalized = normalizeState(primary, levels);
    if (normalized) return { state: normalized, writable: true, warning: null };

    const backup = normalizeState(parseStored(storage.getItem(BACKUP_KEY)), levels);
    if (backup) return { state: backup, writable: true, warning: "We recovered your saved adventure." };
    return {
      state: fallback,
      writable: true,
      warning: primaryRaw ? "We started this level fresh, but your adventure can continue." : null,
    };
  } catch {
    return { state: fallback, writable: false, warning: "Progress will stay here until this tab closes." };
  }
}

export function saveGameState(storage, state, now = () => new Date().toISOString()) {
  if (!storage) return false;
  try {
    const previousRaw = storage.getItem(STORAGE_KEY);
    const previous = parseStored(previousRaw);
    if (previous?.schemaVersion === SCHEMA_VERSION) storage.setItem(BACKUP_KEY, previousRaw);
    const payload = { ...state, schemaVersion: SCHEMA_VERSION, updatedAt: now() };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function resetGameState(storage) {
  if (!storage) return false;
  try {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem(BACKUP_KEY);
    return true;
  } catch {
    return false;
  }
}

export function isLevelUnlocked(levels, state, index) {
  return index >= 0 && index < levels.length;
}

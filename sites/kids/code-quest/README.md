# Code Quest

Code Quest is a tap-first block-coding maze game for early readers. It is a
self-contained Melo Kids experience served at `/code-quest/`.

## Learning progression

The 20 trails are designed for short play sessions. Every trail is directly
selectable from the header or trail map, so a child can replay a favorite or
jump to the right difficulty. Stars reward shorter programs, but stars never
gate progression and hints never reduce the result.

### Start Here

1. **One Hop** — connect one command to one action.
2. **Follow the Trail** — read a sequence from top to bottom.
3. **Which Way?** — introduce a right turn.

### Loops & Clues

4. **Super Repeat** — put Move inside a fixed-count loop.
5. **Corner Quest** — plan a sequence with left and right turns.
6. **Left Lookout** — introduce an `If Path` condition.
7. **Fix Pip's Code** — find and remove one extra command.

### Smart Paths

8. **Until the Star** — repeat an action until the goal.
9. **Path Detective** — place a condition inside an until loop.
10. **Loop Lane** — reuse two fixed-count loops.
11. **Stair Stepper** — repeat a multi-command pattern.
12. **Loop Tune-Up** — debug a loop count.

### Condition Camp

13. **Right Lookout** — test a path relative to Pip's direction.
14. **Ahead Check** — combine a condition with a loop.
15. **Smart Zigzag** — check left and right inside an until loop.
16. **Around the Pond** — repeat movement and turning together.

### Master Trails

17. **Loop Inside a Loop** — nest a small loop inside a larger pattern.
18. **Check, Then Go** — use two different conditions.
19. **Buggy Detective** — repair a conditional loop.
20. **Star Summit** — reuse smart code on a longer unfamiliar trail.

Hints progress from a small clue to a concrete suggestion and, on request, a
reference program the child can run and inspect. Failed runs keep Pip and the
responsible block visible so the child can connect code to behavior.

## Visual language

Maze colors are deliberately high contrast: yellow tiles are the walkable
path, green tiles are hedges, and a red `GO` badge marks the starting square.
An on-screen key repeats that mapping. Code blocks use text and icons alongside
four distinct families: purple movement, blue turns, green loops, and orange
conditions.

## Architecture

- `game-data.mjs` contains deterministic level fixtures, teaching copy, block
  limits, required concepts, and reference programs.
- `engine.mjs` validates the block AST and produces a bounded execution trace.
  Animation consumes that trace separately, so Stop and rerun behavior stay
  predictable.
- `editor.mjs` contains immutable AST editing and sanitization helpers.
- `storage.mjs` owns the versioned, failure-safe local persistence contract.
- `app.js` renders the board and semantic ordered block tree, plays traces, and
  coordinates direct navigation, hints, read-aloud, dialogs, and progress.

## Privacy and saving

The experience has no accounts, analytics, remote API calls, free-text inputs,
or personal data collection. It saves only completion, best stars, best block
count, the current level, per-level code drafts, and a reset identifier in browser
`localStorage` under `melo:kids:code-quest`. A last-known-good backup is retained locally.
Malformed data resets safely; a future schema is not overwritten. If storage
is blocked, the game continues in memory for the current tab.

Each edit saves immediately. Tabs refresh stored progress before writing,
and finishing a run updates scores without replacing a newer draft. Concurrent
edits to the same draft use the last write. After a reset, older tabs switch
to in-memory play on their next save. Reload them to resume device saves.

## Validation

From the repository root:

```bash
node --check sites/kids/code-quest/app.js
node --test sites/kids/code-quest/tests/*.test.mjs
node scripts/validate-sites.mjs
python3 -m http.server 8888 --directory sites/kids
```

Then exercise `/code-quest/` at phone and desktop widths. Check direct level
selection, tap-only and keyboard-only building, nested containers,
Undo/Clear/Stop, progressive hints, read-aloud cancellation, replay, reduced
motion, reload recovery, reset confirmation, browser console output, and failed
network requests.

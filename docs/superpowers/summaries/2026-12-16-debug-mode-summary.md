# debug mode — summary

2026-12-16 · branch `feat/initial-app` · PR not opened · spec `docs/superpowers/specs/2026-12-16-debug-mode-design.md` · plan `docs/superpowers/plans/2026-12-16-debug-mode.md`

## What was built

A Debug mode switch in Settings lets the player right-click or long-press any square and set it to empty or any piece, then play on against the computer from the edited board. A broken board (missing or extra king, pawn on a back rank, side not to move in check, more than 32 pieces) pauses play with a banner until fixed. Games are stored as segments, so edited and paused games survive a reload and the move list shows "position edited" lines.

## Deferred / non-blocking findings

- `src/app/play/play-events.ts:22` — an edit that ends the game plays the game-over sound (spec: "edits make no sound" vs "usual game over") → owner's call; suppress when move count unchanged
- `src/app/play/play-events.ts:10` — an edit turning one finished result into another reopens no dialog → also fire on finished-outcome change
- `src/app/board/edit-menu.ts:94` — the outside tap that closes the menu also selects a piece → stop propagation on the closing pointerdown
- `src/app/board/edit-menu.ts` — no focus return on close, no aria-modal or focus trap; right-click on the open menu shows the browser menu → accessibility polish
- `src/app/board/board.ts` — long press on the promotion picker opens nothing (right-click works) → wire pointer handlers on the picker
- `src/app/board/board.ts` — during a held debug touch press the piece shows on the destination, then snaps back if the menu opens → cosmetic
- `src/app/board/board.spec.ts` — no tests for pointercancel, destroy, debug off mid-press, promotion during a press → add tests
- `src/app/play/play.html` — paused banner `role="status"` is inserted with `@if`, so it may not be announced → keep an always-present live region
- `src/app/play/play.css` — paused banner in the `.actions` row may crowd short landscape phones → check visually, then constrain
- `src/app/core/game/problems.ts` — `isWellFormedFen` looser than chess.js (consecutive digits, en passant rank) → tighten or document
- `src/app/core/storage/storage.ts:153` — stored `debugMode: null` loads as false while other fields reject null → check `=== undefined`
- `src/app/core/game/` — style: `it.each` titles not `should … when …`, local push/let, missing callback return types, duplicated `BOARD_SIZE` → tidy
- `e2e/debug-mode.spec.ts:85` — reload test checks e8 without polling; `boardMarks` duplicates hints.spec `marks` → poll both; share helper

## Manual / smoke tests

- [ ] Long-press a square on a real Android phone: one menu opens, no piece moves — Chromium touch emulation fires no contextmenu on a hold (spec: long-press section)
- [ ] Long-press on an iPhone (Safari) — WebKit can't synthesize touches in e2e (plan Task 6)
- [ ] Right-click and the menu at 320 px on a real phone, and the paused banner with 3 problems in landscape — not visually checked in CI (plan Task 4 Step 4; T5 review)

## Action items

- [ ] Decide whether a game-ending edit should play the game-over sound

## Rulings

- `paused` set in play.ts's view computed as a T4 compile fix — cost if wrong: one line moves
- `outcomeText` returns '' for paused — cost if wrong: one string
- More than 32 pieces pauses the board (`too-many-pieces`, `MAX_PIECES = 32`), and the spec now lists it — cost if wrong: one spec sentence and one problem kind
- Two test fixtures that had 33 pieces by accident were corrected — cost if wrong: two tests reworded
- The edit menu closes only when the position (FEN) changes — cost if wrong: one condition
- Game-over sound after a game-ending edit left as is, surfaced to owner — cost if wrong: one condition in `soundForChange`

## Notable

- Stockfish 19 lite rejects positions with more than 32 pieces ("Invalid FEN. More than 32 pieces on the board") and the worker throws; caught by the final review and probed (`cf4ec73`)
- A long press on a destination of the selected piece played a real move on touch-down; debug touch moves are now held until release (`b036bb3`)
- The promotion picker overlay swallowed right-clicks (`18f8641`)
- Added `src/app/core/game/placement.ts` (FEN placement parse/format) outside the plan's file list, so problems never touch chess.js (`6102f5b`)

## Verification

- `yarn test` → 595 passed
- `yarn lint`, `yarn build`, `yarn tune:check` → OK
- `yarn e2e` → 79 passed, 32 skipped, 0 failed; `yarn e2e:check` → clean

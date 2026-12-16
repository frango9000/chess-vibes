# Triage of parked findings — feat/initial-app

Source: the deferred minors in the implementation ledger and the final whole-branch review (2026-12-16).

## Deferred / non-blocking findings

### Fixed

- startGame never confirmed the chosen level and colour took effect (e2e/helpers.ts) — a9c9377
- New-game e2e test did not check the old moves are gone (e2e/game-flow.spec.ts) — 282b56b
- Board tests too weak: lock, unlock after a view change, movable after resync (src/app/board/*.spec.ts) — c679b0b
- PlayerStrip used NO_ERRORS_SCHEMA for chessground's `<piece>` and relied on CSS specificity (src/app/play/player-strip.ts) — ca75cec
- takeBack updated a `let` inside `forEach`; `resignedBy` helper shadowed by a parameter (src/app/core/game/game.ts) — 7b7464e
- The game-over dialog skipped behind the new-game dialog never appeared if that dialog was then cancelled (src/app/play/play.ts) — 84f376c

### Still deferred

- Worker-side Content Security Policy errors may not reach the page console — the level-5 engine e2e tests fail if the engine never answers.
- ci.yml has no `permissions` or `concurrency` — moved to Task 14, which adds the deploy job.
- Backgrounding on Android mid-think can trip the 15 s timeout and show a false engine error — "Try again" recovers; check during the phone test.
- E2E gaps: castling and en passant are checked on the move list only; helpers hard-code the storage key and version; the offline test does not assert `fromServiceWorker` — the level-5 offline test covers most of it.
- Engine robustness: the 500 ms wait timer is not cleared on cancel; worker `error` is not prevented and `messageerror` is not handled; an undefined `localStorage` is returned as a store; UciClient `init()` twice, an invalid request does not cancel the running search, `pv` read from `info string`, fixed 15 s timeout; no store-level 15 s test — none reachable in the app's flows.
- Unit test gaps: the single-candidate test does not assert MultiPV 4; `randomIndex` assumes `random() < 1`; storage gaps (string version, settings array, finished game); duplicated board test helpers — no behaviour at risk.
- Board: the picker closes on any view identity change; reduced motion is read once — the view computed is stable, and a mid-game OS change is rare.
- Storage: no cap on the stored move list length — the data is the player's own.
- Tooling: `args.ts` map may hold `undefined`; the engine script sets global `fetch = null`; `terminate()` is a no-op; coverage-v8 and vitest ranges; vite peer warning; `e2e/` not linted — Node tooling only, the lockfile pins versions.
- Sparse phone layout (about 110 px of empty paper above and below the board at 375×812) — a look decision for the owner.
- Take back after resigning undoes the resignation and removes the last pair — the spec is silent; arguably useful for a novice.
- Firefox is not tested — a manual game in Firefox during Task 14.
- Two open tabs: the last writer wins — one person on one device.
- Maskable icon corners sit about 1.2 px outside the safe zone — invisible in practice.
- Returned by the review of this wave (owner kept them deferred): the lock test asserts `movable.color` but not the exact `set` argument (board.spec.ts:201-202); `expectMovableFor` has no branch for a non-movable view (board-config.spec.ts:126); e2e helpers hard-code `LEVEL_COUNT` and check orientation, not the stored colour (e2e/helpers.ts:22,95-97); a blank line between test parts removed (game-flow.spec.ts:43).
- Returned by the final fix wave re-review: ConfirmDialog `open()` resets `returnValue`, so a synchronous reopen inside a `confirmed` handler would emit a false `dismissed`.

## Rulings

- Triage #2: the real-chessground cancel test drives `selectSquare` instead of `api.move`, because `api.move` never clears dests or flips the turn — cost if wrong: the test depends on chessground's user-move path.
- Triage #3: `PieceImage` (selector `piece`) sets its layout with a static inline host style and `--piece-image-size`; `.cg-wrap` stays on `.captured` for the cburnett images — cost if wrong: restyling must change the inline style or the variable.
- Triage #3: the `PieceImage` spec does not check the tag name (TestBed renders the root in a div); play.spec checks it — cost if wrong: one spec does not pin the tag.
- Triage #7: a parity calculation instead of `findLastIndex` (the ES2022 lib lacks it) — cost if wrong: none.
- Triage #7: an out-of-scope Prettier change to `DrawReason` was reverted; game.ts still fails `prettier --check` as before — cost if wrong: a formatting nit remains.
- Triage #1: the colour is checked through chessground's orientation class; `LEVEL_COUNT = 8` is hard-coded in the e2e helpers — cost if wrong: the helper needs updating if the level count changes.
- Triage #8: the test plays a move first so "old moves gone" is meaningful — cost if wrong: the test runs about 1 s longer.

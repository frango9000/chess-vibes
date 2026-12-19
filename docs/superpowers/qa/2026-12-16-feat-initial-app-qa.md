# feat/initial-app — QA

2026-12-16 · branch `feat/initial-app` · `0e218e8..8dc8f17` · targets: http://localhost:4400/chess-vibes/ (production build of `8dc8f17`, fresh Playwright context per check, service workers blocked)

## Checks

| # | Check | Traces to | Tier | Target | Result | Evidence |
|---|-------|-----------|------|--------|--------|----------|
| 1 | Debug mode off by default | spec Goal 1, anti-goal | self-reverting | local | pass | switch checked=false; DEBUG tag 0; edit menu 0 after right-click e4 |
| 2 | Debug on survives reload | Goal 1 | self-reverting | local | pass | DEBUG tag visible before and after reload |
| 3 | Edit a square from the menu | Goals 2, 4, 6 | self-reverting | local | pass | 13 choices; white queen on e4; one "position edited" line. A queen added to the start position makes 33 pieces and pauses (by design); with a7 emptied first, d4 played and computer replied d6 (`3-aswritten.png`, `3-variant.png`) |
| 4 | Menu closes without change | spec "Left to the builder" | self-reverting | local | pass | Escape → 0 menus; outside click → 0 menus; 32 pieces, no edit line |
| 5 | Broken board pauses, fix resumes | Goal 5 | self-reverting | local | pass | "Black has no king"; 0 destination marks, no move; after king back, e4 played (`5-paused.png`) |
| 6 | Banner lists every problem | Goal 5 | self-reverting | local | pass | "White has more than one king / White has a pawn on the back rank / There are more than 32 pieces on the board" (`6-banner.png`) |
| 7 | More than 32 pieces pauses | ruling `cf4ec73` | self-reverting | local | pass | "There are more than 32 pieces on the board"; console errors [] (`7-banner.png`) |
| 8 | Edit while the computer thinks (level 8) | Goal 4, anti-goal | self-reverting | local | fail | 3/3 runs: no reply for 12-30 s, "The chess engine did not respond. TRY AGAIN", console "Uncaught [object Object] at r (main-ZJBMC3LU.js:4:20798)". Control (level 8, no edit) replied e5 (`8-engine-error.png`) |
| 9 | Edit that checkmates shows game over | Goal 4, "Keep the sound" | self-reverting | local | pass | fool's-mate edits → "Checkmate. The computer wins." (`9-mate.png`) |
| 10 | Editing a resigned game continues it | Goal 4, resign rule | self-reverting | local | pass | after edit, Resign enabled again, e4 played, reply d5 |
| 11 | Take back stops at the last edit | Goal 7 | self-reverting | local | pass | "1. e4 g5 · position edited · 2. d4 e5" → take back → "1. e4 g5 · position edited", knight on a3 stays, Take back disabled (`11-takeback.png`) |
| 12 | Paused game survives reload | Goal 8 | self-reverting | local | pass | e8 still empty, banner "Black has no king" after reload |
| 13 | Debug off while paused | spec "Calls made" | self-reverting | local | pass | banner adds "Turn on debug mode in Settings to fix the board, or start a new game"; 0 menus, 0 tags (`13-debug-off-paused.png`) |
| 14 | Menu fits at 320 px | spec, smoke test | self-reverting | local | pass | a1 menu l8 t288 r251 b412; h8 menu l69 t184 r312 b308, inside 320×640 (`14-menu-a1.png`, `14-menu-h8.png`) |
| 15 | Long press with touch emulation | Goal 2, smoke test | self-reverting | local | pass | CDP touch hold 600 ms on e2 → 1 menu, 0 selected, pawn stayed on e2 (`15-longpress.png`) |
| 16 | Old `{sanMoves}` save loads | spec "Saved games" (regression) | self-reverting | local | pass | e4 e5 Nf3 replayed, computer replied Be7, d4 then playable (`16-oldformat.png`) |
| 17 | Normal play with debug off | diff (regression) | self-reverting | local | pass | 2 destination marks on e2; e4/c6; no menu or tag; take back → "No moves yet"; new game OK |

## For you

- [ ] Long-press on a real Android phone (Chrome): one menu, no piece moves — Chromium emulation fires no contextmenu on a hold
- [ ] Long-press on an iPhone (Safari) — WebKit touches can't be synthesized here
- [ ] Menu look at 320 px and the paused banner with 3 problems in landscape on a real phone — visual judgement

## Findings

### Fixed

- #8 — engine failed after an edit; root cause (traced): the edit gave White 17 pieces (8 pawns + 3 knights), which Stockfish 19 rejects ("Unsupported position. Too many pieces for WHITE"), crashing the worker; timing was irrelevant. Now pauses with `too-many-pawns` / `too-many-promoted` — 0fd36a2
- `src/app/core/storage/storage.spec.ts` — no test loaded a saved last segment breaking the new rules → test loads it and expects `too-many-promoted` — 902aa7e
- `src/app/core/game/problems.ts` — promotion formula unverified for bishop edge cases → probed against the bundled engine: 7 pawns + 3 bishops (mixed or all light) accepted, 8 pawns + 3 bishops rejected, 9 queens / 1 pawn + 7 queens / 9 rooks accepted; formula matches, no change — verified for 0fd36a2

### Still deferred

- keep-as-test #9 — `e2e/debug-mode.spec.ts` — an edit that checkmates opens the game-over dialog → owner chose to keep deferred (first attempt's edit sequence was wrong: 33 pieces, no mate; corrected: empty f2 and g2, white pawns f3 and g4, empty d8, black queen h4)
- `src/app/core/storage/storage.ts:153` — a game saved before 0fd36a2 whose earlier segment breaks the new rules now loads as no game instead of paused → deferred: only unreleased-branch saves, and such a game could never continue

## Rulings

- Four existing fixtures adjusted to the new rules (back-rank FENs lose a pawn; play-events check test removes the d8 queen first; 33-piece tests also expect `too-many-promoted` before `too-many-pieces`) — cost if wrong: fixtures re-adjusted
- New play-store test removes the d1 queen to stay at 32 pieces — cost if wrong: the exact 33-piece QA board is covered only by the updated 33-piece test
- `MAX_PAWNS = 8` exported from problems.ts and one per-colour ordering test added — cost if wrong: one extra export and test
- The paused-save storage test saves via the spec's `entry()` helper and checks `positionProblems` on the last segment — cost if wrong: test moved or renamed

## Evidence files

- `C:\Users\narf\AppData\Local\Temp\claude\s\332728753415\scratchpad\qa\8-engine-error.png` — engine error notice after edit while thinking
- `C:\Users\narf\AppData\Local\Temp\claude\s\332728753415\scratchpad\qa\` — one screenshot per check named `<n>-*.png`

# Move hints — summary

2026-12-16 · branch `feat/initial-app` · PR not opened · spec `docs/superpowers/specs/2026-12-16-move-hints-design.md` · plan `docs/superpowers/plans/2026-12-16-move-hints.md`

## What was built

Holding a piece now shows visible destination dots (rings on captures), red marks on destinations where the opponent has a legal capture of the moved piece, and red outlines on those attackers when the mouse points at the square. Hovering any piece with a mouse, on any turn, previews its moves as grey dots and rings. The held-piece, last-move and check marks, previously invisible without chessground's brown theme, now show.

## Deferred / non-blocking findings

- `src/app/board/board.ts:171` — a click capture may push the captured piece's preview for one frame → skip refresh while a user move is pending
- `src/app/board/board.ts` (template pointer listeners) — change detection runs on every pointer event, touch included → add listeners by hand in afterNextRender
- `playwright.config.ts:16` — no touch (hasTouch) e2e for tap-hold, risky marks and tap-release → add a WebKit hasTouch project
- `src/app/board/board.ts:153` — pointerleave/pointerup not filtered by pointer type → filter like pointermove, or leave
- `src/app/board/board.spec.ts:517` — fake timers restored inline, leak if a timer throws → restore in afterEach
- `src/app/board/board-config.ts` (hintsFor) — en passant target in a hover preview gets a dot, not a ring → return capture flags from previewMoves
- `src/app/board/board-config.ts` (hintsFor) — parses FEN occupancy even when the preview is empty → early return
- `src/app/board/board.css` — `.oc` ring gradients repeated four times → one custom property for the ring
- `e2e/helpers.ts:82` — unrelated reformat of the startGame assertion → drop or keep
- `e2e/hints.spec.ts` (risky test) — "in red" not asserted as a colour → check the accent in background-image
- `e2e/hints.spec.ts` (move-dest test) — nested for…of over Promise.all → plain loop over nth(i)
- `e2e/hints.spec.ts` (capture ring test) — does not assert the plain e5 preview beside d5 → add one assertion
- `e2e/hints.spec.ts` (UNPAINTED) — a zero-alpha color() value would pass as painted → parse alpha

## Manual / smoke tests

- [ ] Hold a piece and hover on Firefox — Playwright runs Chromium and WebKit only (`2026-12-16-feat-initial-app-triage.md`)
- [ ] Tap-hold, risky marks and tap-release on an Android phone — no touch e2e (final review)

## Action items

None

## Rulings

- attackers() as candidates confirmed by legal moves, plus en passant — cost if wrong: a missed capturer if attackers() omitted one (`3a06f44`)
- Task 1 review Minors 2-5 folded into the same fix round — cost if wrong: small
- fourth hint class `oc` on occupied preview squares, drawn as a grey ring — cost if wrong: one class and CSS rule to remove (`65f67e3`)
- extra e2e test for the preview capture ring — cost if wrong: one test
- `prettier --check .` flags are CRLF working copies; CI runs no prettier — cost if wrong: a format-only commit later
- `defender` renamed `capturer` in hints.ts — cost if wrong: one rename (`477ccc1`)
- e2e `squaresOf` takes an orientation — cost if wrong: a slightly larger helper (`bb9d697`)
- `type RiskMap` alias in hints.spec.ts — cost if wrong: one alias (`477ccc1`)
- occupiedSquares reads FEN placement in board-config — cost if wrong: chess parsing outside the rules module
- re-reviewer's claim that base CSS paints the marks rejected: mutation run failed all 6 tests — cost if wrong: weaker paint tests

## Notable

- chess.js `attackers()` alone was wrong for risky squares: pinned pieces counted, en passant missed; caught by super-probe (`d10d392`)
- Confirming candidates cut risky computation from 14.8 ms to 3.8 ms, 0 mismatches over 14,572 moves (`3a06f44`)
- Hover preview captures were invisible under the piece; plan allowed only three classes (`65f67e3`)
- chessground pools unused squares as display:none with stale classes; e2e counts only visible squares (`bdb197c`)

## Verification

- `yarn test` → 433 passed (23 files)
- `yarn lint`, `yarn build`, `yarn e2e:check` → clean
- `yarn e2e` → 53 passed, 17 skipped (Chromium-only hover tests in WebKit)

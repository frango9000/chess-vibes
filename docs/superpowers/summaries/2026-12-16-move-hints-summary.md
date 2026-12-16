# Move hints — summary

2026-12-16 · branch `feat/initial-app` · PR not opened · spec `docs/superpowers/specs/2026-12-16-move-hints-design.md` · plan `docs/superpowers/plans/2026-12-16-move-hints.md`

## What was built

Holding a piece now shows visible destination dots (rings on captures), red marks on destinations where the opponent has a legal capture of the moved piece, and red outlines on those attackers when the mouse points at the square. Hovering any piece with a mouse, on any turn, previews its moves as grey dots and rings. The held-piece, last-move and check marks, previously invisible without chessground's brown theme, now show.

## Deferred / non-blocking findings

### Fixed

- `playwright.config.ts:16` — no touch e2e for tap-hold, risky marks and tap-release — c438b9f
- `src/app/board/board.spec.ts:530` — fake timers restored inline, leak if a test throws — 6102430
- `e2e/hints.spec.ts:79` — "in red" not asserted as a colour — 6102430
- `e2e/hints.spec.ts:116` — capture ring test did not assert the plain e5 preview — 6102430

### Still deferred

- `src/app/board/board.ts:171` — a click capture may push the captured piece's preview for one frame → skip refresh while a user move is pending (deferred: not visible in practice, fix adds timing logic)
- `src/app/board/board.ts:76` — change detection runs on every pointer event, touch included → add listeners by hand in afterNextRender (deferred: cheap today, changes working code)
- `src/app/board/board.ts:153` — pointerleave/pointerup not filtered by pointer type → filter like pointermove (deferred: harmless)
- `src/app/board/board-config.ts:150` — en passant target in a hover preview gets a dot, not a ring → return capture flags from previewMoves (deferred: rare, matches the spec's wording)
- `src/app/board/board-config.ts:150` — parses FEN occupancy even when the preview is empty → early return (deferred: negligible cost)
- `src/app/board/board.css:50` — `.oc` ring gradients repeated three times → one custom property for the ring (deferred: style only)
- `e2e/hints.spec.ts:72` — nested for…of over Promise.all → plain loop over nth(i) (deferred: style only)
- `e2e/hints.spec.ts:9` — a zero-alpha color() value would pass as painted → parse alpha (deferred: current CSS cannot produce it)
- `e2e/helpers.ts:82` — unrelated reformat of the startGame assertion, committed in bdb197c (deferred: reverting is churn)
- `e2e/hints.spec.ts` (touch test) — may not catch a regression only in the board's pointerup refresh, since chessground's select callback also refreshes (returned by the triage reviewer: declined to judge)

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
- triage: touch test runs only in a `touch-webkit` project (iPhone 15 preset, `@touch` tag) — cost if wrong: other tests never run on a phone viewport (`c438b9f`)
- triage: `tapSquare` helper added to e2e/helpers.ts — cost if wrong: a small helper API change (`c438b9f`)
- triage: touch hold check asserts some move-dest plus exact risky a6, c4 — cost if wrong: bishop destinations not checked exactly (`c438b9f`)
- triage: red check resolves `--accent` via a probe span — cost if wrong: fails if `.risky` stops using `--accent` (`6102430`)
- triage: `afterEach(vi.useRealTimers)` scoped to describe('hints') — cost if wrong: new fake-timer tests elsewhere need their own cleanup (`6102430`)
- re-reviewer's claim that base CSS paints the marks rejected: mutation run failed all 6 tests — cost if wrong: weaker paint tests

## Notable

- chess.js `attackers()` alone was wrong for risky squares: pinned pieces counted, en passant missed; caught by super-probe (`d10d392`)
- Confirming candidates cut risky computation from 14.8 ms to 3.8 ms, 0 mismatches over 14,572 moves (`3a06f44`)
- Hover preview captures were invisible under the piece; plan allowed only three classes (`65f67e3`)
- chessground pools unused squares as display:none with stale classes; e2e counts only visible squares (`bdb197c`)

## Verification

- `yarn test` → 433 passed (23 files)
- `yarn lint`, `yarn build`, `yarn e2e:check` → clean
- `yarn e2e` → 54 passed, 17 skipped (71 tests, incl. one touch-webkit test)

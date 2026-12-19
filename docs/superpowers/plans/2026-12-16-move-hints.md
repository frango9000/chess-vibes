# chess-vibes move hints Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the board's move marks visible, mark risky destinations of a held piece in red,
outline the attackers of a pointed-at destination, and preview any hovered piece's moves.

**Architecture:** Two pure functions in `src/app/core/game/hints.ts` compute risky destinations
and a piece's moves over chess.js. `board-config.ts` maps hint state to chessground square classes
and maps a pointer position to a square. The `Board` component tracks the held piece (chessground
`events.select`) and the pointer, and pushes `highlight.custom` classes; `board.css` styles every
mark in the newspaper palette.

**Tech Stack:** Angular 22 (zoneless, signals), chess.js 1.4.0, chessground 10.5.0
(`highlight.custom`, `events.select`), Vitest + jsdom, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-move-hints-design.md` (and the main design
`docs/superpowers/specs/2026-12-16-chess-vibes-design.md`). Read both before any task.

## Global Constraints

- Everything in the main plan's Global Constraints holds
  (`docs/superpowers/plans/2026-12-16-chess-vibes.md`): Yarn only, explicit types, no mutation,
  `should … when …` test names in three blank-line-separated parts, core imports nothing from
  `@angular/*`, conventional commits with one `Co-Authored-By` trailer, gitleaks before commits.
- Palette: ink `#161514`, panel `#ebe5d8`, accent `#c8321f` (use the `tokens.css` custom properties
  with these as fallbacks). No other colours, no SVG shapes, no arrows; `drawable` stays disabled.
- Hover features react to mouse pointers only (`pointerType === 'mouse'`); touch keeps tap-to-hold
  and tap-to-place with risky marks.

## Review Focus

1. **Stale hints.** After a move, take back, new game or the computer's reply, no red mark,
   outline or preview from the old position stays on the board. (Task 2)
2. **Flipped board.** With orientation black, pointing at a square previews that square's piece,
   not its mirror. (Task 2: `squareAt` test for black)
3. **Promotion destinations.** A pawn about to promote is judged as a queen and gets one mark per
   square, not four. (Task 1)
4. **Hover on the computer's turn and while it thinks.** Preview works; nothing becomes movable.
   (Task 2)
5. **Checked king.** Check glow and risky marks coexist on the same board without one hiding the
   other. (Task 2 CSS; Task 3 e2e checks the class is present)

---

### Task 1: Hint rules

**Files:**
- Create: `src/app/core/game/hints.ts`, `src/app/core/game/hints.spec.ts`

**Interfaces:**
- Consumes: `MoveInput` from `src/app/core/game/game.ts`; chess.js `Chess`, `Square`.
- Produces:

```ts
export function riskyDestinations(
  fen: string,
  legalMoves: readonly MoveInput[],
  from: Square,
): ReadonlyMap<Square, readonly Square[]>; // destination → squares of enemy pieces with a legal capture of the moved piece; only risky destinations, sorted
export function previewMoves(fen: string, square: Square): readonly Square[]; // as if the piece's side were to move; sorted; [] when empty or illegal
```

- [ ] **Step 1: Write the failing tests** in `hints.spec.ts` (build FENs with `positionOf` or a
  `Chess` from the move lists):
  - after `e4 d5`, `riskyDestinations(fen, legalMoves, 'f1')` equals
    `new Map([['a6', ['b7', 'b8']], ['c4', ['d5']]])` (e2, d3, b5 are safe and absent).
  - in the promotion position after `h4 g5 hxg5 h6 gxh6 Bg7 hxg7 Nf6`, from `g7`: `g8` maps to
    `['f6', 'h8']`, `h8` is absent, and the map has no duplicate entries for the four promotion moves.
  - `riskyDestinations` returns an empty map when `from` has no legal moves (e.g. `a1` at the start).
  - it does not mutate `legalMoves` (freeze the array).
  - a pinned piece is not an attacker: in `4k3/8/4n3/8/8/8/1B6/4R1K1 w - - 0 1`, from `b2` the
    destination `d4` is absent (the knight on e6 is pinned by the rook on e1).
  - en passant counts: in `4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1`, from `e2`, `e4` maps to `['d4']`.
  - `previewMoves(startFen, 'g8')` is `['f6', 'h6']` (Black's knight while White is to move);
    `previewMoves(startFen, 'e4')` is `[]` (empty square).
  - after `e4 f5 Qh5+` (Black to move, in check), `previewMoves(fen, 'h5')` is `[]`
    (switching the turn would leave Black in check with White to move: illegal).
  - `previewMoves(startFen, 'e2')` is `['e3', 'e4']`.
- [ ] **Step 2: Run** `yarn test --include "**/game/hints.spec.ts"`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** For each distinct destination of `from` (promotion moves: use the
  `'q'` entry), play the move on a fresh `Chess(fen)`; the opponent is then to move, and the risky
  attackers are the `from` squares of its legal verbose moves with `to` equal to the destination,
  plus, when the move was a two-square pawn advance, its en passant captures (`flags` contains
  `'e'`). Do not use `attackers()`: it counts pinned pieces. For `previewMoves`, when the piece's
  side is not to move, rebuild the FEN with that side to move and the en passant field cleared;
  chess.js accepts a FEN whose side not to move is in check, so check that explicitly and return
  `[]`; otherwise the distinct `to` squares of `moves({ square, verbose: true })`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `yarn test` and `yarn lint`.
- [ ] **Step 5: Commit** `feat(game): add risky destination and move preview rules`.

### Task 2: Board marks and hints

**Files:**
- Modify: `src/app/board/board-config.ts`, `src/app/board/board-config.spec.ts`,
  `src/app/board/board.ts`, `src/app/board/board.spec.ts`, `src/app/board/board.css`

**Interfaces:**
- Consumes: `riskyDestinations`, `previewMoves` (Task 1); `BoardView` (existing).
- Produces:

```ts
export interface HintState {
  readonly risky: readonly Square[];
  readonly attackers: readonly Square[];
  readonly preview: readonly Square[];
}
export const NO_HINTS: HintState;
export function toHintClasses(hints: HintState): Map<Key, string>; // classes 'risky' | 'attacker' | 'preview', space-joined when a square has several
export function squareAt(bounds: DOMRectReadOnly, orientation: Color, x: number, y: number): Square | null;
```

- [ ] **Step 1: Write the failing tests.**
  - `toHintClasses({ risky: ['c4'], attackers: ['d5'], preview: [] })` gives `c4 → 'risky'`,
    `d5 → 'attacker'`; a square in two lists gets both classes.
  - `squareAt` on a 400×400 board at (0,0): `(25, 375)` is `a1` for white and `h8` for black;
    `(375, 25)` is `h8` for white and `a1` for black; outside the bounds is `null`.
  - `toChessgroundConfig` sets `highlight: { lastMove: true, check: true }` (custom classes are
    pushed separately) and still passes the existing tests.
  - `board.spec.ts` with the fake `CHESSGROUND`:
    - selecting `f1` through the captured `events.select` after `e4 d5` (player white, movable)
      calls `api.set` with `highlight.custom` holding `a6 → 'risky'` and `c4 → 'risky'`;
    - a mouse `pointermove` over the `c4` square while `f1` is held adds `d5 → 'attacker'`;
    - with nothing held, a mouse `pointermove` over `g8` adds `f6 → 'preview'` and
      `h6 → 'preview'`, also when `movableColor` is null; a `touch` pointermove changes nothing;
    - `pointerleave` clears attackers and preview; a new `view` clears every hint (stale hints);
    - with orientation black, pointing at the screen position of white's `a1` previews `h8`'s piece.
- [ ] **Step 2: Run** `yarn test --include "**/board/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.** The board keeps the held square. Chessground calls `events.select`
  on every click (destinations and empty squares too) and delivers it through `setTimeout(…, 1)`,
  after its own state has changed: in the callback, read `api.state.selected` (undefined means
  nothing is held); also clear the held square on a move and on a new view. It keeps the risky map for it, and the pointer square;
  it pushes `highlight.custom` through `api.set` on every change. Pointer listeners go on the
  board host element, read `pointerType`, and use `squareAt` with the `cg-board` bounds.
- [ ] **Step 4: Style the marks in `board.css`** (the bug fix and the new marks), scoped under
  `app-board`: `square.move-dest` a centred ink dot about 26% of the square;
  `square.move-dest.oc` an ink ring; `square.selected` the panel colour; `square.last-move` a
  faint ink tint (about 12% opacity); `square.check` a radial accent glow; `square.risky` the dot
  or ring in the accent instead of ink; `square.attacker` an inset accent outline about 3px;
  `square.preview` a grey dot (ink at about 35% opacity). `square.move-dest:hover` keeps the
  pointer cursor.
- [ ] **Step 5: Run** `yarn test`, `yarn lint`, `yarn build`. Expected: PASS. Then check in a real
  browser: `yarn build`, `node e2e/static-server.mjs`, a throwaway Playwright script in the scratch
  folder that starts a level-1 game, plays `e2`→`e4`, waits for the reply, clicks the `f1` bishop
  and screenshots, then hovers a black knight and screenshots. Look at both. Commit no script.
- [ ] **Step 6: Commit** `feat(board): show move marks, risky squares and hover previews`.

### Task 3: End-to-end hints

**Files:**
- Modify: `e2e/game-flow.spec.ts` (or create `e2e/hints.spec.ts`), `e2e/helpers.ts` if a helper
  is needed

**Interfaces:**
- Consumes: `seedGame`, `clickSquare`, `startGame` from `e2e/helpers.ts`; the square classes of
  Task 2.

- [ ] **Step 1: Write the tests.** Chromium and WebKit unless stated:
  - `should mark legal destinations when the player holds a piece`: start as White on level 1,
    click `e2`; the board has `square.move-dest` elements for `e3` and `e4`, and their computed
    `background-image` or `box-shadow` is not `none` (the marks are visible).
  - `should mark risky destinations in red when a capture awaits there`: seed `['e4', 'd5']` as
    White on level 1, click `f1`; exactly two `square.risky` elements exist.
  - `should outline the attackers when pointing at a risky square` (Chromium): same seed, click
    `f1`, move the mouse to `c4`; one `square.attacker` exists.
  - `should preview a piece's moves on hover` (Chromium): start as White on level 1, move the mouse
    over `g8`; two `square.preview` elements exist, and moving the mouse off the board removes them.
- [ ] **Step 2: Run** `yarn build && yarn e2e`. Expected: PASS, no Content Security Policy errors.
  A failure is a defect in Task 2: fix it there with a unit test.
- [ ] **Step 3: Commit** `test(e2e): cover move marks, risky squares and hover previews`.

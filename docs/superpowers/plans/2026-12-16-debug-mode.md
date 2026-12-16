# chess-vibes debug mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Settings switch that lets the player change what stands on any square (right-click or
long-press menu) and play on against the computer from the edited board, which is saved.

**Architecture:** A game becomes a list of segments (start FEN + SAN moves); an edit opens a new
segment, or changes the start of an empty last one. Pure rules in `src/app/core/game/` check a
board for problems (a broken board gives the outcome `paused`) and apply edits. The store gains
`editSquare`; the board gains a debug input, a context/long-press menu and an `edited` output; the
play page shows the DEBUG tag, the paused banner and "position edited" lines.

**Tech Stack:** Angular 22 (zoneless, signals), chess.js 1.4.0, chessground 10.5.0, Vitest +
jsdom, Playwright (chromium, webkit, touch-webkit projects).

**Spec:** `docs/superpowers/specs/2026-12-16-debug-mode-design.md` (and the main design
`docs/superpowers/specs/2026-12-16-chess-vibes-design.md`). Read both before any task.

## Global Constraints

- Everything in the main plan's Global Constraints holds
  (`docs/superpowers/plans/2026-12-16-chess-vibes.md`): Yarn only, explicit types, no mutation,
  `should … when …` test names in three blank-line-separated parts, `src/app/core` imports nothing
  from `@angular/*`, conventional commits with one `Co-Authored-By` trailer, gitleaks before
  commits. No new dependencies.
- Palette and fonts from `src/styles/tokens.css` only (ink `#161514`, panel `#ebe5d8`, accent
  `#c8321f`). Piece images in the menu reuse `PieceImage` (`src/app/play/piece-image.ts`).
- Storage stays at version 1: old records (`sanMoves`) and old settings (no `debugMode`) must load;
  e2e `seedGame` writes the old shape and must keep working.
- Debug mode off changes nothing: no menu, no tag, browser right-click not prevented.
- Standard start FEN: `rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1`.

## Review Focus

1. **Updating the app with a saved game and settings.** An old-shape game and settings without
   `debugMode` load unchanged. (Task 1 and Task 3 storage tests)
2. **Edit while the computer thinks.** Its late move for the old board is never applied; it
   searches again on the new board. (Task 3 store test)
3. **A broken board reaches nothing that needs a legal one** (chess.js, the engine, hover
   previews, risky marks). (Task 2 `positionOf` test; Task 4 paused-view test)
4. **Android fires `contextmenu` on long-press.** Long-press then `contextmenu`, or the reverse,
   opens one menu. (Task 4 test)
5. **Debug mode off.** `contextmenu` on the board is not `defaultPrevented` and no menu opens.
   (Task 4 test; Task 6 e2e)

---

### Task 1: Segmented game record

**Files:**
- Modify: `src/app/core/game/game.ts`, `game.spec.ts`; `src/app/core/storage/storage.ts`,
  `storage.spec.ts`; `src/app/core/tuning/match.ts` (only if it stops compiling);
  `src/app/play/play.ts`, `src/app/play/play-events.ts` and their specs (compile fixes only:
  read moves through `allMoves`).

**Interfaces:**
- Produces (in `game.ts`):

```ts
export const START_FEN: string; // standard start, see Global Constraints
export interface Segment { readonly startFen: string; readonly sanMoves: readonly string[] }
export interface GameRecord {
  readonly playerColor: Color; readonly levelId: number;
  readonly segments: readonly Segment[]; // never empty
  readonly resigned: boolean;
}
export function allMoves(record: GameRecord): readonly string[]; // every segment's moves, in order
// newGame, positionOf, playMove, takeBack, resign keep their signatures.
```

- `positionOf` replays every segment (each from its own `startFen`); `capturedBy` counts captures
  across all segments; `lastMove` is the last segment's last move, or `null` when it has none.
  `playMove` appends to the last segment. `takeBack` works inside the last segment only: the
  player's parity comes from that segment's start turn; it removes the player's last move and
  everything after it, and returns the same record (`===`) when the segment has no player move.
- Storage keeps version 1 and accepts both `{ sanMoves }` (one segment from `START_FEN`) and
  `{ segments }`; it saves `{ segments }`.

- [ ] **Step 1: Write the failing tests** in `game.spec.ts` and `storage.spec.ts`:
  - `should start a new game with one segment from the standard position when created`
  - `should keep the computer's first move when taking back in a segment that starts with the computer`:
    player `w`, segments `[{ startFen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', sanMoves: ['e5', 'Nf3', 'Nc6'] }]`
    → `takeBack` gives `sanMoves ['e5']`; from `['e5']` it returns the same record.
  - `should not take back across a segment boundary when the last segment has no moves`:
    segments `[{ START_FEN, ['e4', 'e5'] }, { startFen: 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', sanMoves: [] }]`
    → same record; `positionOf(...).lastMove` is `null`.
  - `should count captures from every segment when building the position`.
  - `should list every segment's moves in order when asked for all moves`.
  - `should load an old saved game as one segment when it has sanMoves`;
    `should save and load a segmented game when it has an edit`.
- [ ] **Step 2: Run** `yarn test --include "src/app/core/**/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces above; update callers until `yarn build` compiles.
- [ ] **Step 4: Run** `yarn test && yarn lint && yarn build && yarn tune:check`. Expected: PASS.
- [ ] **Step 5: Commit** `refactor(game): store a game as segments of moves`.

### Task 2: Board problems and square edits

**Files:**
- Create: `src/app/core/game/problems.ts`, `problems.spec.ts`, `src/app/core/game/edit.ts`,
  `edit.spec.ts`
- Modify: `src/app/core/game/game.ts`, `game.spec.ts`; `src/app/core/storage/storage.ts`, spec;
  `src/app/play/game-over-dialog.ts`, `play-events.ts` (handle the new outcome kind)

**Interfaces:**
- Consumes: Task 1's `Segment`, `GameRecord`, `START_FEN`, `positionOf`.
- Produces:

```ts
// problems.ts (imports nothing from game.ts)
export type PositionProblem =
  | { readonly kind: 'missing-king'; readonly color: Color }
  | { readonly kind: 'extra-kings'; readonly color: Color }
  | { readonly kind: 'pawn-on-back-rank'; readonly color: Color }
  | { readonly kind: 'opponent-in-check'; readonly color: Color }; // color = side NOT to move
export function isWellFormedFen(fen: string): boolean; // 6 fields, 8 ranks of 8, piece letters, w|b, castling, ep
export function positionProblems(fen: string): readonly PositionProblem[];
// order: white then black; within a colour: missing-king, extra-kings, pawn-on-back-rank, opponent-in-check

// game.ts
export type Outcome = /* existing kinds */ | { readonly kind: 'paused'; readonly problems: readonly PositionProblem[] };
export function isFinished(outcome: Outcome): boolean; // checkmate | resigned | draw

// edit.ts
export type EditPiece = { readonly color: Color; readonly type: PieceSymbol } | null;
export function editSquare(record: GameRecord, square: Square, piece: EditPiece): GameRecord;
```

- `positionOf` on a last segment whose start has problems (it then has no moves) returns
  `{ fen: startFen, turn: <from fen>, inCheck: false, outcome: { kind: 'paused', problems },
  legalMoves: [], lastMove: null, capturedBy: <earlier segments> }` without touching chess.js.
  `playMove` throws `IllegalMoveError` on a paused board.
- `editSquare` builds the new start from the current board (`positionOf(record).fen`): same side to
  move, en passant `-`, half-move `0`, full-move kept; a castling right survives only if it was
  already held and its king and rook still stand on their start squares (e1/h1, e1/a1, e8/h8,
  e8/a8). An empty last segment gets the new start; otherwise a new segment is appended. Any change
  sets `resigned: false`; an edit that changes nothing returns the same record (`===`).
- `opponent-in-check` uses an attack test on the board as placed (chess.js `attackers` on a copy
  with a valid stand-in is fine, or own code); it is computed only when both sides have exactly one
  king.
- Storage rejects a record whose `startFen` is not well formed, whose non-last segment has
  problems, or whose last segment has problems and moves.

- [ ] **Step 1: Write the failing tests:**
  - `problems.spec.ts`: from `START_FEN` → `[]`; `'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w kq - 0 1'`
    → `[{ kind: 'missing-king', color: 'w' }]`; `START_FEN` with a white king added on d4 →
    `extra-kings w`; white pawn on a8 → `pawn-on-back-rank w`; a white queen on e7 with white to
    move → `[{ kind: 'opponent-in-check', color: 'b' }]`.
  - `edit.spec.ts`:
    - `should change the empty first segment when editing before any move`: `editSquare(newGame('w', 1), 'e2', null)`
      → one segment, start `'rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1'`.
    - `should open a new segment when editing after moves`: after `['e4', 'e5']`, `d8` → `null`
      → second segment `'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'`, no moves.
    - `should drop a castling right for good when its rook leaves`: from start, `h1` → `null` gives
      castling `Qkq`; then `h1` → white rook still gives `Qkq`.
    - `should ignore an edit that changes nothing`: `e2` → white pawn returns the same record.
    - `should clear a resignation when the board is edited`.
    - `should end the game when an edit makes checkmate`: segment `'k7/8/1K6/8/8/8/8/8 b - - 0 1'`,
      `b7` → white queen → outcome `{ kind: 'checkmate', winner: 'w' }`.
  - `game.spec.ts`: `should pause without calling chess.js when the king is missing` (outcome
    `paused` with `missing-king w`, `legalMoves []`); `should refuse a move on a paused board`.
  - `storage.spec.ts`: `should load a paused game when its last segment has no moves`;
    `should reject a saved game when a paused segment has moves`.
- [ ] **Step 2: Run** `yarn test --include "src/app/core/**/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement** the interfaces; make `outcomeText` and `gameEnded` compile with the new
  kind (`gameEnded` becomes: previous not finished and current finished, via `isFinished`).
- [ ] **Step 4: Run** `yarn test && yarn lint && yarn build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(game): check boards for problems and apply square edits`.

### Task 3: Debug setting and store edits

**Files:**
- Modify: `src/app/core/storage/storage.ts`, spec; `src/app/play/play-store.ts`, spec;
  `src/app/play/play-events.ts`, spec

**Interfaces:**
- Consumes: Task 2's `editSquare`, `EditPiece`, `isFinished`.
- Produces: `Settings` gains `readonly debugMode: boolean` (default `false`); `PlayStore` gains
  `editSquare(square: Square, piece: EditPiece): void`.
- `editSquare` does nothing unless `settings().debugMode` and a record exists; otherwise
  invalidates the turn (cancels a running search), commits `editSquare(record, …)` and starts the
  computer's turn if it is to move on a playing board. `restore` keeps a paused game (only finished
  games are dropped).

- [ ] **Step 1: Write the failing tests:**
  - storage: `should load old settings with debug mode off when debugMode is missing` (other fields
    kept).
  - store: `should ignore an edit when debug mode is off`;
    `should discard the computer's late move when the board is edited while it thinks` (deferred
    gateway: edit during the search, resolve the old search, the record holds no computer move;
    a new search starts for the new board);
    `should start the computer's turn when an edit leaves it to move`;
    `should keep a paused game when restoring`.
  - events: `should not report a game end when an edit pauses the board`.
- [ ] **Step 2: Run** `yarn test --include "src/app/{core,play}/**/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `yarn test && yarn lint && yarn build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(play): add the debug setting and square edits to the store`.

### Task 4: Edit menu on the board

**Files:**
- Create: `src/app/board/edit-menu.ts`, `edit-menu.spec.ts`
- Modify: `src/app/board/board.ts`, `board.spec.ts`, `board-config.ts`, `board-config.spec.ts`,
  `board.css`

**Interfaces:**
- Consumes: `EditPiece` (Task 2); `squareAt` from `board-config.ts`; `PieceImage`.
- Produces:

```ts
// board-config.ts
export interface BoardView { /* existing fields */ readonly paused: boolean }
export interface SquareEdit { readonly square: Square; readonly piece: EditPiece }
export const LONG_PRESS_MS: number = 500;
export const LONG_PRESS_SLOP_PX: number = 10;
// board.ts
readonly debug: InputSignal<boolean>; // input(false)
readonly edited: OutputEmitterRef<SquareEdit>;
// edit-menu.ts: selector 'app-edit-menu'; data-testid="edit-menu"; 13 buttons:
//   data-testid="edit-empty" (text "Empty"), then "edit-w-k" … "edit-w-p", "edit-b-k" … "edit-b-p"
//   in order k q r b n p, each aria-label "White king" … "Black pawn", showing a PieceImage.
```

- With `debug()` true: `contextmenu` on the board is prevented and opens the menu for the square
  under the pointer (`squareAt`); a touch `pointerdown` held `LONG_PRESS_MS` without moving more
  than `LONG_PRESS_SLOP_PX` opens it too, and that press must not select, drag or move a piece
  (probed: chessground selects the touched piece when a hold is released, so the board must undo or
  prevent that selection). A
  second open for the same press (Android fires `contextmenu` on long-press) is ignored. Opening
  the menu releases a held piece, closes the promotion picker as a cancel, and clears hint marks.
  The menu sits next to the square, stays inside the board, closes on Escape, on a choice, and on a
  click or tap outside; a choice emits `edited`.
- With `view().paused` true no hint or hover preview is computed (never call `hintsFor` /
  `riskyDestinations` / `previewMoves` on a paused FEN).

- [ ] **Step 1: Write the failing tests:**
  - `should not prevent the context menu when debug mode is off` (`defaultPrevented` false, no
    `app-edit-menu`).
  - `should open the edit menu for the right-clicked square when debug mode is on`, with black
    orientation as well (square from `squareAt`).
  - `should emit the chosen piece when a menu entry is picked` → `{ square: 'd8', piece: null }`
    for `edit-empty`; `{ square: 'e4', piece: { color: 'b', type: 'q' } }` for `edit-b-q`.
  - `should open one menu when a long press is followed by a context menu event` (fake timers).
  - `should not open the menu when the finger moves during a long press`.
  - `should close the menu on Escape`.
  - `should compute no hints when the view is paused` (spy on the hint functions or assert no
    `preview`/`risky` classes after hovering and pointing).
- [ ] **Step 2: Run** `yarn test --include "src/app/board/**/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `yarn test && yarn lint && yarn build`; then a real-browser check (port
  4321 static server on a fresh `yarn build`, stop it by its own id): right-click opens the menu at
  a 320 px wide viewport and at 1280 px, fully on screen. Expected: PASS, screenshots looked at.
- [ ] **Step 5: Commit** `feat(board): edit squares from a menu in debug mode`.

### Task 5: Play page

**Files:**
- Modify: `src/app/play/settings-dialog.ts`, spec; `src/app/play/move-list.ts`, spec;
  `src/app/play/play.ts`, `play.html`, `play.css`, `play.spec.ts`

**Interfaces:**
- Consumes: `PlayStore.editSquare`, `Settings.debugMode` (Task 3), `SquareEdit`, `Board.debug`,
  `Board.edited`, `BoardView.paused` (Task 4), `PositionProblem`, `isFinished` (Task 2).
- Produces:

```ts
// move-list.ts (replaces toMoveRows)
export type MoveListEntry =
  | { readonly kind: 'edit' }
  | { readonly kind: 'row'; readonly number: number; readonly white: string | null; readonly black: string | null };
export function toMoveEntries(segments: readonly Segment[]): readonly MoveListEntry[];
// play.ts
export function problemText(problem: PositionProblem): string;
```

- Copy (exact): settings checkbox label `Debug mode` (`data-testid="debug-toggle"`); tag `DEBUG`
  (`data-testid="debug-tag"`, beside the opponent strip, only while debug mode is on); banner
  heading `Board paused` (`data-testid="paused-banner"`, one `<li>` per problem); problem texts
  `White has no king`, `White has more than one king`, `White has a pawn on the back rank`,
  `Black is in check but it is White's turn` (colours swapped likewise); with debug mode off the
  banner adds `Turn on debug mode in Settings to fix the board, or start a new game`; move-list
  edit line `position edited` (`data-testid="move-edit"`, not a move cell); player label
  `You · board paused` while paused.
- `toMoveEntries` adds an `edit` entry before every segment whose `startFen` is not `START_FEN`;
  row numbers come from each segment's full-move field; a segment starting with Black opens with a
  row whose `white` is `null` (shown as `…`).

- [ ] **Step 1: Write the failing tests:**
  - move list: segments `[{ START_FEN, ['e4', 'e5', 'Nf3'] }, { startFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/1PPP1PPP/RNBQKB1R b KQkq - 0 2', sanMoves: ['Nc6', 'Bc4'] }]`
    → `[row 1 e4 e5, row 2 Nf3 null, edit, row 2 null Nc6, row 3 Bc4 null]`.
  - settings: `should save debug mode when the toggle changes`.
  - play: `should show the debug tag only when debug mode is on`;
    `should list every problem in the paused banner when the board is paused`;
    `should add the settings hint to the banner when debug mode is off`;
    `should pass board edits to the store`.
- [ ] **Step 2: Run** `yarn test --include "src/app/play/**/*.spec.ts"`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `yarn test && yarn lint && yarn build`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(play): show debug mode, the paused banner and edit lines`.

### Task 6: End-to-end debug mode

**Files:**
- Create: `e2e/debug-mode.spec.ts`; modify `e2e/helpers.ts` if a helper is needed (e.g.
  `enableDebugMode`, `editSquare(page, square, testId, orientation)`).

- [ ] **Step 1: Write the tests** (chromium and webkit unless stated; start a level 1 game as
  White):
  - `should not open the edit menu when debug mode is off`: right-click e2 → no `edit-menu`.
  - `should empty a square and play on against the computer when debug mode is on`: enable debug
    mode in Settings, right-click d8, pick `edit-empty` → d8 empty, `move-edit` visible; play e2e4
    → the computer replies.
  - `should pause the board until the king is back`: e1 → `edit-empty` → `paused-banner` contains
    `White has no king`, clicking e2 shows no `move-dest`; e1 → `edit-w-k` → banner gone, clicking
    e2 shows `move-dest`.
  - `should keep an edited board after a reload`: d8 empty, reload → d8 still empty, `move-edit`
    visible.
  - `should open the edit menu on a long press` (Chromium only, in a `describe` with
    `test.use({ hasTouch: true })`; not tagged `@touch`): through a CDP session
    (`page.context().newCDPSession(page)`) send `Input.dispatchTouchEvent` `touchStart` at the e2
    centre, wait 600 ms, `touchEnd` → `edit-menu` visible and no `square.selected`. Probed: this
    reaches chessground for real (without the fix, the hold-and-release leaves e2 selected), while
    WebKit cannot build synthetic `Touch` objects ("Illegal constructor"). Chromium's touch
    emulation fires no `contextmenu` on a hold, so the Android "open once" path stays a unit test
    (Task 4).
- [ ] **Step 2: Run** `yarn build && yarn e2e`. Expected: PASS, no Content Security Policy
  errors. A failure is a defect in Tasks 1-5: fix it there with a unit test.
- [ ] **Step 3: Commit** `test(e2e): cover debug mode editing, pausing and reload`.

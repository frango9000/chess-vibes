# chess-vibes debug mode — design

Status: draft for the owner's review, 2026-12-16. An addition to
[the main design](2026-12-16-chess-vibes-design.md).

## Intent

The owner wants to set up positions and play on against the computer: to cheat mid-game, to build
scenarios to practise, and to explore. A debug mode, switched on in Settings, lets them change what
stands on any square, then keep playing from the edited board.

## Goals

1. **Switch.** A "Debug mode" switch in Settings, off by default, saved with the other settings.
   While it is on, a small "DEBUG" tag shows next to the board.
2. **Edit menu.** With debug mode on, right-clicking a square (mouse) or long-pressing it (touch)
   opens a menu next to that square with 13 choices: Empty, then the six white pieces and the six
   black pieces (king, queen, rook, bishop, knight, pawn), shown as piece images. Picking one puts
   it on the square (or empties it) and closes the menu. With debug mode off, right-click behaves
   as it does today (the browser's menu) and long-press does nothing new.
3. **Edits at any time.** Editing works on the player's turn, while the computer is thinking, and
   after the game has ended.
4. **Play on.** After an edit it is still the same side's turn as before. If the computer was
   thinking, its search is abandoned and it starts again on the new board. If the game had ended
   and the edited board is playable, the game continues. An edit can end the game itself
   (checkmate, stalemate, insufficient material); the usual game-over dialog then shows.
5. **Paused board.** Any edit is accepted, even one that leaves a position chess cannot play. While
   it is broken, a banner lists every problem in plain words, e.g. "Black has no king", "White has
   two kings", "White pawn on the back rank", "Black is in check but it is White's turn". Nobody can
   move, the move hints and hover previews are off, and the computer waits. The game resumes on its
   own as soon as an edit fixes the last problem.
6. **Move list.** An edit appears in the move list as a "position edited" line; later moves follow
   below it. Consecutive edits with no move between them show as one line.
7. **Take back.** Take back works as today, back to the most recent edit, and never undoes an edit.
   To undo an edit, edit again.
8. **Saved.** An edited game, paused or not, is saved and survives a reload like any other game.

## Non-goals

- Choosing whose turn it is, castling rights or the en passant square by hand.
- Undoing or redoing edits; editing the move history.
- Copying or pasting positions (FEN), drag-to-edit, a separate board editor screen.
- Hiding debug mode from other users or protecting it.

## Anti-goals

- Debug mode changing anything while it is off: no menu, no tag, no blocked browser right-click.
- A broken board that crashes the app, reaches the engine, or loses the saved game.
- An edit that leaves stale state behind: a held piece, open promotion picker, hint marks, or a
  late computer move for the old board.

## Rules the edits change quietly

- **Castling:** a side keeps a castling right only while its king and that rook stand on their
  starting squares; an edit that moves either away loses the right for good (rights never come
  back by putting the pieces back).
- **En passant:** never available right after an edit.
- **Draw counters:** the fifty-move count and repetition history start again from the edited
  board.

## Approaches

- **A. Segments (chosen).** A game becomes a list of segments: a starting position plus the moves
  played from it. An edit closes the current segment and opens a new one from the edited board,
  broken or not. Only the last segment can be played or taken back; the move list shows all of
  them. Fits goals 6-8 directly and keeps today's move rules.
- **B. Event log.** Save every move and edit in one list and replay it. More general (could undo
  edits later), but a broken board cannot be loaded into chess.js, so replay needs its own board
  model; more change to working code for a take-back rule the owner did not want.
- **C. Latest position only.** Store the edited position and the moves since then; earlier moves
  vanish. Simplest, but drops the "position edited" history.
- **Not saving edited games** was considered: it saves roughly a fifth of the work but loses a
  set-up position whenever a phone closes the tab in the background. The owner chose to save.

## Decided how

- **Game record.** `GameRecord` keeps `playerColor`, `levelId` and `resigned`, and replaces
  `sanMoves` with `segments: readonly { startFen: string; sanMoves: readonly string[] }[]`
  (at least one). The first segment of a new game starts from the standard position. Edits and
  every rule for them live in `src/app/core/game/` as pure functions, like the rest of the rules;
  components only call them.
- **Broken boards.** The start of the last segment may be a placement chess.js rejects. A pure
  check returns the list of problems for a position (each side exactly one king; no pawn on the
  first or last rank; the side not to move is not in check; no more than 32 pieces in all, because
  the bundled Stockfish rejects a larger board as an invalid FEN and its worker crashes; no more
  than 8 pawns per side, and no more pieces per side than its missing pawns could have promoted
  to, because the bundled Stockfish rejects such a board too). An empty
  list means playable. Only playable positions are given to chess.js.
- **Saved games from before this change** (with `sanMoves`) load as one segment from the standard
  position. A saved record that does not load is treated as no game, as today.
- **Saved settings from before this change** (no `debugMode` field) load with debug mode off and
  every other setting kept; today's loader rejects a settings object with a missing field, so it
  must accept this one. Storage drops any entry whose `version` differs, so if the version changes,
  the loader must convert version-1 settings and games instead of discarding them.
- **Resign** still ends the game; editing a resigned game continues it if the board is playable
  (goal 4).
- **Captured pieces** (shown beside the players) count only real captures made by moves; pieces
  removed or added by edits do not count.
- **Promotion picker, held piece, hints:** an edit closes the picker (as a cancel), releases any
  held piece and clears hint marks.

Calls made after the builder check (the owner may overrule any):

- **Switching debug mode off while the board is paused.** The paused state belongs to the game,
  not the mode, so the banner stays and adds "Turn on debug mode in Settings to fix the board, or
  start a new game". Only the tag, the menu and long-press follow the switch.
- **Take back always lands on the player's turn**, as today: it removes moves back to and
  including the player's last move in the current segment. In a segment that starts with the
  computer to move, the computer's first move stays. Take back is off when the current segment has
  no player move.
- **Empty segments merge.** An edit to a segment with no moves changes that segment's start instead
  of opening a new one. The move list shows a "position edited" line at the start of every segment
  whose start is not the standard position.
- **Small rules:** an edit that changes nothing is ignored; edits make no sound, except that an edit that ends the game plays the usual game-over sound; any edit clears
  `resigned`; a paused board counts as an unfinished game on reload; move numbers in a segment
  come from its starting position (a segment can start with Black to move).

## Left to the builder

- The menu's exact look and placement (it must stay on screen near the square, close on Escape and
  on a click or tap outside, and be usable on a 320 px wide phone).
- The long-press duration (about half a second) and how it avoids starting a drag or a move;
  moving the finger cancels it. Chrome on Android also fires `contextmenu` on a long-press, so the
  menu must open once, not twice, whichever fires first.
- The wording of each problem in the banner, and where the banner and tag sit.
- Whether the storage version changes for the new record shape (within the rule above).
- Testing as for the rest of the app: unit tests for the rules and storage, component tests, and
  e2e for right-click editing, long-press on the touch project, the paused banner and reload.

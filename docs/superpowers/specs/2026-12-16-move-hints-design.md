# chess-vibes move hints — design

Status: approved by the owner on 2026-12-16. A small change to the board of
[the main design](2026-12-16-chess-vibes-design.md).

## Intent

The owner is new to chess. While playing they want to see, without working it out in their head,
where a piece can go and which of those squares would get it captured. They also want to explore
the position by pointing at pieces, their own or the computer's.

## Goals

1. **Visible marks (a bug).** The board already lets the player click a piece to hold it and click
   a square to place it, and chessground already marks legal destinations, the held piece, the
   last move and a king in check. Those marks are invisible, because their colours live in
   chessground's brown theme, which the build leaves out. Style them in the newspaper palette:
   - legal destination: a small ink dot (a ring on an occupied square, i.e. a capture);
   - held piece: a panel-grey square;
   - last move: a faint tint;
   - king in check: a red glow.
2. **Risky destinations.** While the player holds a piece, each destination where the moved piece
   could be captured at once is marked with a red (accent) dot or ring instead of an ink one. Works
   with mouse and touch.
3. **Attackers.** With a mouse, pointing at a destination of the held piece outlines in red every
   enemy piece that could capture it there.
4. **Hover preview.** With a mouse and nothing held, pointing at any piece, either colour, on any
   turn (including while the computer thinks), shows grey dots on the squares it could move to as
   if it were that side's turn.

## Non-goals

- Pins, recaptures, defended squares or exchange value: "risky" means only that some enemy piece
  could capture the moved piece on its very next move.
- Hints for the computer's moves, arrows, or any analysis from the engine.
- Hover on touch screens (they have none); a setting to turn hints off.

## Anti-goals

- Hints that disagree with the rules (a risky dot on a safe square, or a missing one).
- Clutter that breaks the print look: no arrows, no SVG layer, no colours outside the palette.
- Chess logic in components: the rules stay in `src/app/core/`.

## Constraints

All of the main design's constraints hold (core imports nothing from Angular; explicit types; no
mutation; tests named `should … when …`; offline; CSP). The accent `#c8321f` stays reserved for
the latest move and the primary action, plus these danger marks and check, which are warnings.

## Approaches

- **Chosen: pure functions in the rules module, drawn through chessground's per-square classes.**
  `src/app/core/game/` gains a function that plays a candidate move on a copy of the position and
  lists the opponent's legal moves that capture the moved piece, and a
  function that lists a piece's moves as if it were that side's turn. The board passes the results
  to chessground as `highlight.custom` square classes, styled in `board.css`.
- Rejected: chessground's SVG drawing layer (`drawable.autoShapes`) — circles and arrows clash with
  the print look and add visual noise.
- Rejected: computing threats inside the board component — breaks the rule that chess logic lives
  in the rules module and is unit-tested there.

## Decided

- "Could capture it" = after the move, the opponent has a legal move that captures the moved
  piece: one landing on the destination, or an en passant capture of a pawn that just advanced two
  squares. chess.js `attackers()` alone is not enough: it counts pinned pieces and a king stepping into
  check, which would mark safe squares red (checked 2026-12-16: a pinned knight is an "attacker" but
  has no legal capture; an en passant capture is a legal capture but not an "attacker"). It may
  serve as a cheap candidate list, each candidate confirmed by its legal moves. Defended
  squares still count as risky. A king's legal moves never land on attacked squares, so king
  destinations are never red.
- Promotion destinations are judged with the promoted queen.
- Hover preview of a piece whose side is not to move uses the position with the turn switched; if
  switching the turn makes the position illegal (that side's opponent in check), the preview shows
  nothing. chess.js accepts such a FEN without error (checked 2026-12-16), so this is an explicit
  check. When the piece's side is already to move, the FEN is used unchanged, so a legal en passant
  capture shows in its preview.
- While a piece is held, pointing at squares only drives the attacker outline; the hover preview
  is off until the piece is placed or released.

## Left to the builder

The exact sizes and tints of the marks within the palette; how pointer position maps to a square
(chessground exposes the board bounds and orientation); whether risky-destination data is
computed once per selection or per position.

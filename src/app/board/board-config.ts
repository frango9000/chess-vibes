import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Color, Square } from 'chess.js';
import type { MoveInput, PromotionPiece } from '../core/game/game';

export interface BoardView {
  readonly fen: string;
  readonly orientation: Color;
  readonly turn: Color;
  readonly movableColor: Color | null;
  readonly legalMoves: readonly MoveInput[];
  readonly lastMove: readonly [Square, Square] | null;
  readonly inCheck: boolean;
}

type ChessgroundColor = 'white' | 'black';

function colorName(color: Color): ChessgroundColor {
  return color === 'w' ? 'white' : 'black';
}

export function destsOf(legalMoves: readonly MoveInput[]): Map<Key, Key[]> {
  const dests: Map<Key, Key[]> = new Map<Key, Key[]>();
  legalMoves.forEach((move: MoveInput): void => {
    const targets: Key[] = dests.get(move.from) ?? [];
    if (!targets.includes(move.to)) {
      targets.push(move.to);
    }
    dests.set(move.from, targets);
  });
  return dests;
}

const PROMOTION_ORDER: readonly PromotionPiece[] = ['q', 'r', 'b', 'n'];

export function promotionChoices(
  legalMoves: readonly MoveInput[],
  from: Square,
  to: Square,
): readonly PromotionPiece[] {
  const offered: ReadonlySet<PromotionPiece | undefined> = new Set<PromotionPiece | undefined>(
    legalMoves
      .filter((move: MoveInput): boolean => move.from === from && move.to === to)
      .map((move: MoveInput): PromotionPiece | undefined => move.promotion),
  );
  return PROMOTION_ORDER.filter((piece: PromotionPiece): boolean => offered.has(piece));
}

export function toChessgroundConfig(
  view: BoardView,
  onMove: (from: Key, to: Key) => void,
  reducedMotion: boolean,
): Config {
  return {
    fen: view.fen,
    orientation: colorName(view.orientation),
    turnColor: colorName(view.turn),
    check: view.inCheck,
    lastMove: view.lastMove === null ? undefined : [...view.lastMove],
    movable: {
      free: false,
      color: view.movableColor === null ? undefined : colorName(view.movableColor),
      dests: destsOf(view.legalMoves),
      showDests: true,
    },
    premovable: { enabled: false },
    drawable: { enabled: false },
    animation: { enabled: !reducedMotion },
    events: { move: onMove },
  };
}

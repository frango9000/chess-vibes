import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Color, Square } from 'chess.js';
import type { EditPiece } from '../core/game/edit';
import type { MoveInput, PromotionPiece } from '../core/game/game';
import { previewMoves } from '../core/game/hints';

export interface BoardView {
  readonly fen: string;
  readonly orientation: Color;
  readonly turn: Color;
  readonly movableColor: Color | null;
  readonly legalMoves: readonly MoveInput[];
  readonly lastMove: readonly [Square, Square] | null;
  readonly inCheck: boolean;
  readonly paused: boolean;
}

export interface SquareEdit {
  readonly square: Square;
  readonly piece: EditPiece;
}

export interface MenuAnchor {
  readonly x: number;
  readonly below: boolean;
  readonly y: number;
}

export const LONG_PRESS_MS: number = 500;
export const LONG_PRESS_SLOP_PX: number = 10;

export interface HintState {
  readonly risky: readonly Square[];
  readonly attackers: readonly Square[];
  readonly preview: readonly Square[];
  readonly previewCaptures: readonly Square[];
}

export const NO_HINTS: HintState = {
  risky: [],
  attackers: [],
  preview: [],
  previewCaptures: [],
};

const FILES: string = 'abcdefgh';
const BOARD_SQUARES: number = 8;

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

export function toHintClasses(hints: HintState): Map<Key, string> {
  const classes: Map<Key, string[]> = new Map<Key, string[]>();
  const add: (squares: readonly Square[], name: string) => void = (
    squares: readonly Square[],
    name: string,
  ): void => {
    squares.forEach((square: Square): void => {
      classes.set(square, [...(classes.get(square) ?? []), name]);
    });
  };
  add(hints.risky, 'risky');
  add(hints.attackers, 'attacker');
  add(hints.preview, 'preview');
  add(hints.previewCaptures, 'oc');
  return new Map<Key, string>(
    [...classes].map(([square, names]: [Key, string[]]): [Key, string] => [
      square,
      names.join(' '),
    ]),
  );
}

export function sameHints(first: HintState, second: HintState): boolean {
  const key: (hints: HintState) => string = (hints: HintState): string =>
    [hints.risky, hints.attackers, hints.preview, hints.previewCaptures]
      .map((squares: readonly Square[]): string => squares.join(','))
      .join('|');
  return key(first) === key(second);
}

export function squareAt(
  bounds: DOMRectReadOnly,
  orientation: Color,
  x: number,
  y: number,
): Square | null {
  if (bounds.width <= 0 || bounds.height <= 0) {
    return null;
  }
  const column: number = Math.floor(((x - bounds.x) / bounds.width) * BOARD_SQUARES);
  const row: number = Math.floor(((y - bounds.y) / bounds.height) * BOARD_SQUARES);
  if (column < 0 || column >= BOARD_SQUARES || row < 0 || row >= BOARD_SQUARES) {
    return null;
  }
  const file: number = orientation === 'w' ? column : BOARD_SQUARES - 1 - column;
  const rank: number = orientation === 'w' ? BOARD_SQUARES - row : row + 1;
  return `${FILES[file]}${rank}` as Square;
}

const SQUARE_PERCENT: number = 100 / BOARD_SQUARES;

export function menuAnchor(square: Square, orientation: Color): MenuAnchor {
  const file: number = FILES.indexOf(square[0]);
  const rank: number = Number(square[1]) - 1;
  const column: number = orientation === 'w' ? file : BOARD_SQUARES - 1 - file;
  const row: number = orientation === 'w' ? BOARD_SQUARES - 1 - rank : rank;
  const below: boolean = row < BOARD_SQUARES / 2;
  return {
    x: (column + 0.5) * SQUARE_PERCENT,
    below,
    y: (below ? row + 1 : BOARD_SQUARES - row) * SQUARE_PERCENT,
  };
}

function occupiedSquares(fen: string): ReadonlySet<Square> {
  const occupied: Set<Square> = new Set<Square>();
  fen
    .split(' ')[0]
    .split('/')
    .forEach((rankText: string, index: number): void => {
      let file: number = 0;
      for (const symbol of rankText) {
        if (/\d/.test(symbol)) {
          file += Number(symbol);
        } else {
          occupied.add(`${FILES[file]}${BOARD_SQUARES - index}` as Square);
          file += 1;
        }
      }
    });
  return occupied;
}

export function hintsFor(
  fen: string,
  held: Square | null,
  risky: ReadonlyMap<Square, readonly Square[]>,
  pointed: Square | null,
): HintState {
  if (held !== null) {
    return {
      risky: [...risky.keys()],
      attackers: pointed === null ? [] : (risky.get(pointed) ?? []),
      preview: [],
      previewCaptures: [],
    };
  }
  const preview: readonly Square[] = pointed === null ? [] : previewMoves(fen, pointed);
  const occupied: ReadonlySet<Square> = occupiedSquares(fen);
  return {
    risky: [],
    attackers: [],
    preview,
    previewCaptures: preview.filter((square: Square): boolean => occupied.has(square)),
  };
}

export function toChessgroundConfig(
  view: BoardView,
  onMove: (from: Key, to: Key) => void,
  reducedMotion: boolean,
  onSelect: (key: Key) => void = (): void => undefined,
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
    highlight: { lastMove: true, check: true },
    animation: { enabled: !reducedMotion },
    events: { move: onMove, select: onSelect },
  };
}

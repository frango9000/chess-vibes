import type { Color, PieceSymbol, Square } from 'chess.js';
import { positionOf } from './game';
import type { GameRecord, Segment } from './game';
import { formatPlacement, parsePlacement } from './placement';
import type { Board, PlacedPiece } from './placement';

export type EditPiece = { readonly color: Color; readonly type: PieceSymbol } | null;

interface CastlingRight {
  readonly flag: string;
  readonly color: Color;
  readonly rookFile: number;
}

const FILES: string = 'abcdefgh';
const KING_FILE: number = 4;
const CASTLING_RIGHTS: readonly CastlingRight[] = [
  { flag: 'K', color: 'w', rookFile: 7 },
  { flag: 'Q', color: 'w', rookFile: 0 },
  { flag: 'k', color: 'b', rookFile: 7 },
  { flag: 'q', color: 'b', rookFile: 0 },
];

function homeRow(color: Color): number {
  return color === 'w' ? 7 : 0;
}

function standsAt(
  board: Board,
  row: number,
  file: number,
  color: Color,
  type: PieceSymbol,
): boolean {
  const piece: PlacedPiece | null = board[row]?.[file] ?? null;
  return piece?.color === color && piece.type === type;
}

function keepsRight(board: Board, right: CastlingRight): boolean {
  const row: number = homeRow(right.color);
  return (
    standsAt(board, row, KING_FILE, right.color, 'k') &&
    standsAt(board, row, right.rookFile, right.color, 'r')
  );
}

function castlingAfter(castling: string, board: Board): string {
  const kept: string = CASTLING_RIGHTS.filter(
    (right: CastlingRight): boolean => castling.includes(right.flag) && keepsRight(board, right),
  )
    .map((right: CastlingRight): string => right.flag)
    .join('');
  return kept === '' ? '-' : kept;
}

function withPiece(board: Board, square: Square, piece: EditPiece): Board {
  const file: number = FILES.indexOf(square[0] as string);
  const row: number = 8 - Number(square[1]);
  return board.map((rank: readonly (PlacedPiece | null)[], rankIndex: number) =>
    rankIndex === row
      ? rank.map((current: PlacedPiece | null, fileIndex: number) =>
          fileIndex === file ? piece : current,
        )
      : rank,
  );
}

function appendOrReplace(record: GameRecord, startFen: string): GameRecord {
  const last: Segment = record.segments[record.segments.length - 1] as Segment;
  const segment: Segment = { startFen, sanMoves: [] };
  const segments: readonly Segment[] =
    last.sanMoves.length === 0
      ? [...record.segments.slice(0, -1), segment]
      : [...record.segments, segment];
  return { ...record, segments, resigned: false };
}

export function editSquare(record: GameRecord, square: Square, piece: EditPiece): GameRecord {
  const [placement, turn, castling, , , fullMove] = positionOf(record).fen.split(' ') as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const board: Board = parsePlacement(placement) as Board;
  const edited: Board = withPiece(board, square, piece);
  const editedPlacement: string = formatPlacement(edited);
  if (editedPlacement === placement) {
    return record;
  }
  const startFen: string = `${editedPlacement} ${turn} ${castlingAfter(castling, edited)} - 0 ${fullMove}`;
  return appendOrReplace(record, startFen);
}

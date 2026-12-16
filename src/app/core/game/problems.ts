import type { Color } from 'chess.js';
import { parsePlacement, turnOfFen } from './placement';
import type { Board, PlacedPiece } from './placement';

export type PositionProblem =
  | { readonly kind: 'missing-king'; readonly color: Color }
  | { readonly kind: 'extra-kings'; readonly color: Color }
  | { readonly kind: 'pawn-on-back-rank'; readonly color: Color }
  | { readonly kind: 'too-many-pawns'; readonly color: Color }
  | { readonly kind: 'too-many-promoted'; readonly color: Color }
  | { readonly kind: 'opponent-in-check'; readonly color: Color }
  | { readonly kind: 'too-many-pieces' };

interface Cell {
  readonly row: number;
  readonly file: number;
}

// Stockfish refuses a position with more pieces than this
export const MAX_PIECES: number = 32;
// Stockfish also refuses a side with more pawns than this, or with more pieces than its
// missing pawns could have promoted to
export const MAX_PAWNS: number = 8;

const COLORS: readonly Color[] = ['w', 'b'];
const CASTLING_PATTERN: RegExp = /^(?:-|K?Q?k?q?)$/;
const EN_PASSANT_PATTERN: RegExp = /^(?:-|[a-h][36])$/;
const COUNTER_PATTERN: RegExp = /^(?:0|[1-9]\d*)$/;
const FULL_MOVE_PATTERN: RegExp = /^[1-9]\d*$/;
const KNIGHT_STEPS: readonly (readonly [number, number])[] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];
const ROOK_DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
const BISHOP_DIRECTIONS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];
const BOARD_SIZE: number = 8;

export function isWellFormedFen(fen: string): boolean {
  const fields: readonly string[] = fen.split(' ');
  if (fields.length !== 6) {
    return false;
  }
  const [placement, turn, castling, enPassant, halfMoves, fullMoves] = fields;
  return (
    parsePlacement(placement) !== null &&
    (turn === 'w' || turn === 'b') &&
    castling.length > 0 &&
    CASTLING_PATTERN.test(castling) &&
    EN_PASSANT_PATTERN.test(enPassant) &&
    COUNTER_PATTERN.test(halfMoves) &&
    FULL_MOVE_PATTERN.test(fullMoves)
  );
}

function piecesOf(board: Board, color: Color): readonly PlacedPiece[] {
  return board
    .flat()
    .filter((piece: PlacedPiece | null): piece is PlacedPiece => piece?.color === color);
}

function isOnBoard(row: number, file: number): boolean {
  return row >= 0 && row < BOARD_SIZE && file >= 0 && file < BOARD_SIZE;
}

function pieceAt(board: Board, row: number, file: number): PlacedPiece | null {
  return isOnBoard(row, file) ? (board[row]?.[file] ?? null) : null;
}

function findKing(board: Board, color: Color): Cell | null {
  for (let row: number = 0; row < BOARD_SIZE; row++) {
    for (let file: number = 0; file < BOARD_SIZE; file++) {
      const piece: PlacedPiece | null = pieceAt(board, row, file);
      if (piece?.color === color && piece.type === 'k') {
        return { row, file };
      }
    }
  }
  return null;
}

function isAttackedByStepper(
  board: Board,
  target: Cell,
  attacker: Color,
  type: PlacedPiece['type'],
  steps: readonly (readonly [number, number])[],
): boolean {
  return steps.some(([rowStep, fileStep]: readonly [number, number]): boolean => {
    const piece: PlacedPiece | null = pieceAt(board, target.row + rowStep, target.file + fileStep);
    return piece?.color === attacker && piece.type === type;
  });
}

function isAttackedBySlider(
  board: Board,
  target: Cell,
  attacker: Color,
  types: readonly PlacedPiece['type'][],
  directions: readonly (readonly [number, number])[],
): boolean {
  return directions.some(([rowStep, fileStep]: readonly [number, number]): boolean => {
    let row: number = target.row + rowStep;
    let file: number = target.file + fileStep;
    while (isOnBoard(row, file) && pieceAt(board, row, file) === null) {
      row += rowStep;
      file += fileStep;
    }
    const piece: PlacedPiece | null = pieceAt(board, row, file);
    return piece?.color === attacker && types.includes(piece.type);
  });
}

function isAttacked(board: Board, target: Cell, attacker: Color): boolean {
  const pawnRow: number = attacker === 'w' ? 1 : -1;
  return (
    isAttackedByStepper(board, target, attacker, 'n', KNIGHT_STEPS) ||
    isAttackedByStepper(board, target, attacker, 'p', [
      [pawnRow, -1],
      [pawnRow, 1],
    ]) ||
    isAttackedByStepper(board, target, attacker, 'k', [...ROOK_DIRECTIONS, ...BISHOP_DIRECTIONS]) ||
    isAttackedBySlider(board, target, attacker, ['r', 'q'], ROOK_DIRECTIONS) ||
    isAttackedBySlider(board, target, attacker, ['b', 'q'], BISHOP_DIRECTIONS)
  );
}

function hasPawnOnBackRank(board: Board, color: Color): boolean {
  return [...(board[0] ?? []), ...(board[BOARD_SIZE - 1] ?? [])].some(
    (piece: PlacedPiece | null): boolean => piece?.color === color && piece.type === 'p',
  );
}

function kingCount(board: Board, color: Color): number {
  return piecesOf(board, color).filter((piece: PlacedPiece): boolean => piece.type === 'k').length;
}

function countOf(pieces: readonly PlacedPiece[], type: PlacedPiece['type']): number {
  return pieces.filter((piece: PlacedPiece): boolean => piece.type === type).length;
}

function promotedPieceCount(pieces: readonly PlacedPiece[]): number {
  return (
    Math.max(0, countOf(pieces, 'q') - 1) +
    Math.max(0, countOf(pieces, 'r') - 2) +
    Math.max(0, countOf(pieces, 'b') - 2) +
    Math.max(0, countOf(pieces, 'n') - 2)
  );
}

function materialProblem(board: Board, color: Color): PositionProblem | null {
  const pieces: readonly PlacedPiece[] = piecesOf(board, color);
  const pawns: number = countOf(pieces, 'p');
  if (pawns > MAX_PAWNS) {
    return { kind: 'too-many-pawns', color };
  }
  if (promotedPieceCount(pieces) > MAX_PAWNS - pawns) {
    return { kind: 'too-many-promoted', color };
  }
  return null;
}

function isInCheck(board: Board, color: Color): boolean {
  const king: Cell | null = findKing(board, color);
  return king !== null && isAttacked(board, king, color === 'w' ? 'b' : 'w');
}

function problemsOfColor(
  board: Board,
  color: Color,
  turn: Color,
  checkable: boolean,
): readonly PositionProblem[] {
  const kings: number = kingCount(board, color);
  const problems: PositionProblem[] = [];
  if (kings === 0) {
    problems.push({ kind: 'missing-king', color });
  }
  if (kings > 1) {
    problems.push({ kind: 'extra-kings', color });
  }
  if (hasPawnOnBackRank(board, color)) {
    problems.push({ kind: 'pawn-on-back-rank', color });
  }
  const material: PositionProblem | null = materialProblem(board, color);
  if (material !== null) {
    problems.push(material);
  }
  if (checkable && color !== turn && isInCheck(board, color)) {
    problems.push({ kind: 'opponent-in-check', color });
  }
  return problems;
}

export function positionProblems(fen: string): readonly PositionProblem[] {
  const board: Board = parsePlacement(fen.split(' ')[0] ?? '') ?? [];
  const turn: Color = turnOfFen(fen);
  const checkable: boolean = COLORS.every((color: Color): boolean => kingCount(board, color) === 1);
  const colorProblems: readonly PositionProblem[] = COLORS.flatMap(
    (color: Color): readonly PositionProblem[] => problemsOfColor(board, color, turn, checkable),
  );
  const crowded: boolean =
    board.flat().filter((piece: PlacedPiece | null): boolean => piece !== null).length > MAX_PIECES;
  return crowded ? [...colorProblems, { kind: 'too-many-pieces' }] : colorProblems;
}

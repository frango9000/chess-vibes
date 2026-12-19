import type { Color, PieceSymbol } from 'chess.js';

export interface PlacedPiece {
  readonly color: Color;
  readonly type: PieceSymbol;
}

export type Board = readonly (readonly (PlacedPiece | null)[])[];

const PIECE_TYPES: readonly PieceSymbol[] = ['p', 'n', 'b', 'r', 'q', 'k'];
const BOARD_SIZE: number = 8;

function parseRank(rank: string): readonly (PlacedPiece | null)[] | null {
  const squares: (PlacedPiece | null)[] = [];
  for (const symbol of rank) {
    if (/^[1-8]$/.test(symbol)) {
      squares.push(...Array<null>(Number(symbol)).fill(null));
      continue;
    }
    const type: PieceSymbol = symbol.toLowerCase() as PieceSymbol;
    if (!PIECE_TYPES.includes(type) || symbol.length !== 1) {
      return null;
    }
    squares.push({ color: symbol === type ? 'b' : 'w', type });
  }
  return squares.length === BOARD_SIZE ? squares : null;
}

export function parsePlacement(placement: string): Board | null {
  const ranks: readonly string[] = placement.split('/');
  if (ranks.length !== BOARD_SIZE) {
    return null;
  }
  const board: readonly (readonly (PlacedPiece | null)[] | null)[] = ranks.map(parseRank);
  return board.every((rank: readonly (PlacedPiece | null)[] | null): boolean => rank !== null)
    ? (board as Board)
    : null;
}

function formatRank(rank: readonly (PlacedPiece | null)[]): string {
  return rank
    .map((piece: PlacedPiece | null): string =>
      piece === null ? '1' : piece.color === 'w' ? piece.type.toUpperCase() : piece.type,
    )
    .join('')
    .replace(/1+/g, (run: string): string => String(run.length));
}

export function formatPlacement(board: Board): string {
  return board.map(formatRank).join('/');
}

export function turnOfFen(fen: string): Color {
  return fen.split(' ')[1] === 'b' ? 'b' : 'w';
}

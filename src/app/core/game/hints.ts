import { Chess } from 'chess.js';
import type { Color, Move, Square } from 'chess.js';
import type { MoveInput } from './game';

const NO_EN_PASSANT: string = '-';
const FEN_TURN_FIELD: number = 1;
const FEN_EN_PASSANT_FIELD: number = 3;

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function sortedUnique(squares: readonly Square[]): Square[] {
  return [...new Set<Square>(squares)].sort();
}

function distinctDestinations(from: Square, legalMoves: readonly MoveInput[]): MoveInput[] {
  const byDestination: Map<Square, MoveInput> = new Map<Square, MoveInput>();
  legalMoves
    .filter((move: MoveInput): boolean => move.from === from)
    .forEach((move: MoveInput): void => {
      const known: MoveInput | undefined = byDestination.get(move.to);
      if (known === undefined || move.promotion === 'q') {
        byDestination.set(move.to, move);
      }
    });
  return [...byDestination.values()];
}

function capturingSquares(fen: string, move: MoveInput): Square[] {
  const chess: Chess = new Chess(fen);
  const played: Move = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  const advancedTwo: boolean = played.flags.includes('b');
  const captures: Square[] = chess
    .moves({ verbose: true })
    .filter(
      (reply: Move): boolean => reply.to === move.to || (advancedTwo && reply.flags.includes('e')),
    )
    .map((reply: Move): Square => reply.from);
  return sortedUnique(captures);
}

export function riskyDestinations(
  fen: string,
  legalMoves: readonly MoveInput[],
  from: Square,
): ReadonlyMap<Square, readonly Square[]> {
  const risky: Map<Square, readonly Square[]> = new Map<Square, readonly Square[]>();
  distinctDestinations(from, legalMoves).forEach((move: MoveInput): void => {
    const attackers: Square[] = capturingSquares(fen, move);
    if (attackers.length > 0) {
      risky.set(move.to, attackers);
    }
  });
  return risky;
}

function withTurn(fen: string, color: Color): string {
  const fields: string[] = fen.split(' ');
  if (fields[FEN_TURN_FIELD] === color) {
    return fen;
  }
  fields[FEN_TURN_FIELD] = color;
  fields[FEN_EN_PASSANT_FIELD] = NO_EN_PASSANT;
  return fields.join(' ');
}

function isInCheck(chess: Chess, color: Color): boolean {
  const king: Square | undefined = chess
    .board()
    .flat()
    .find((cell) => cell !== null && cell.type === 'k' && cell.color === color)?.square;
  return king !== undefined && chess.isAttacked(king, opposite(color));
}

function loadSwitched(fen: string, color: Color): Chess | null {
  try {
    const chess: Chess = new Chess(withTurn(fen, color));
    return isInCheck(chess, opposite(color)) ? null : chess;
  } catch {
    return null;
  }
}

export function previewMoves(fen: string, square: Square): readonly Square[] {
  const piece: { readonly color: Color } | undefined = new Chess(fen).get(square);
  if (piece === undefined) {
    return [];
  }
  const chess: Chess | null = loadSwitched(fen, piece.color);
  if (chess === null) {
    return [];
  }
  return sortedUnique(chess.moves({ square, verbose: true }).map((move: Move): Square => move.to));
}

import { Chess } from 'chess.js';
import type { Color, Move, Piece, Square } from 'chess.js';
import type { MoveInput } from './game';

const NO_EN_PASSANT: string = '-';
const FEN_TURN_FIELD: number = 1;
const FEN_EN_PASSANT_FIELD: number = 3;
const FIRST_FILE: number = 'a'.charCodeAt(0);
const LAST_FILE: number = 'h'.charCodeAt(0);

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

function canCaptureOn(
  chess: Chess,
  from: Square,
  destination: Square,
  enPassant: boolean,
): boolean {
  return chess
    .moves({ square: from, verbose: true })
    .some(
      (reply: Move): boolean =>
        reply.to === destination || (enPassant && reply.flags.includes('e')),
    );
}

function adjacentSquares(square: Square): Square[] {
  const file: number = square.charCodeAt(0);
  return [file - 1, file + 1]
    .filter((code: number): boolean => code >= FIRST_FILE && code <= LAST_FILE)
    .map((code: number): Square => `${String.fromCharCode(code)}${square[1]}` as Square);
}

function candidateAttackers(chess: Chess, destination: Square, advancedTwo: boolean): Square[] {
  const defender: Color = chess.turn();
  const attackers: Square[] = chess.attackers(destination, defender);
  const neighbours: Square[] = advancedTwo
    ? adjacentSquares(destination).filter((square: Square): boolean => {
        const piece: Piece | undefined = chess.get(square);
        return piece?.type === 'p' && piece.color === defender;
      })
    : [];
  return sortedUnique([...attackers, ...neighbours]);
}

function capturingSquares(fen: string, move: MoveInput): Square[] {
  const chess: Chess = new Chess(fen);
  let played: Move;
  try {
    played = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
  } catch {
    return [];
  }
  const advancedTwo: boolean = played.flags.includes('b');
  return candidateAttackers(chess, move.to, advancedTwo).filter((candidate: Square): boolean =>
    canCaptureOn(chess, candidate, move.to, advancedTwo),
  );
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
  const king: Square | undefined = chess.findPiece({ type: 'k', color })[0];
  return king !== undefined && chess.isAttacked(king, opposite(color));
}

function loadSwitched(fen: string, color: Color): Chess | null {
  const chess: Chess = new Chess(withTurn(fen, color));
  return isInCheck(chess, opposite(color)) ? null : chess;
}

export function previewMoves(fen: string, square: Square): readonly Square[] {
  const piece: Piece | undefined = new Chess(fen).get(square);
  if (piece === undefined) {
    return [];
  }
  const chess: Chess | null = loadSwitched(fen, piece.color);
  if (chess === null) {
    return [];
  }
  return sortedUnique(chess.moves({ square, verbose: true }).map((move: Move): Square => move.to));
}

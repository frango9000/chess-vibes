import { Chess } from 'chess.js';
import type { Color, Move, PieceSymbol, Square } from 'chess.js';
import { turnOfFen } from './placement';
import { positionProblems } from './problems';
import type { PositionProblem } from './problems';

export type PromotionPiece = 'q' | 'r' | 'b' | 'n';

export interface MoveInput {
  readonly from: Square;
  readonly to: Square;
  readonly promotion?: PromotionPiece;
}

export const START_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export interface Segment {
  readonly startFen: string;
  readonly sanMoves: readonly string[];
}

export interface GameRecord {
  readonly playerColor: Color;
  readonly levelId: number;
  readonly segments: readonly Segment[];
  readonly resigned: boolean;
}

export type DrawReason =
  | 'stalemate'
  | 'insufficient-material'
  | 'threefold-repetition'
  | 'fifty-moves';

export type Outcome =
  | { readonly kind: 'playing' }
  | { readonly kind: 'checkmate'; readonly winner: Color }
  | { readonly kind: 'resigned'; readonly winner: Color }
  | { readonly kind: 'draw'; readonly reason: DrawReason }
  | { readonly kind: 'paused'; readonly problems: readonly PositionProblem[] };

export interface Position {
  readonly fen: string;
  readonly turn: Color;
  readonly inCheck: boolean;
  readonly outcome: Outcome;
  readonly legalMoves: readonly MoveInput[];
  readonly lastMove: readonly [Square, Square] | null;
  readonly capturedBy: {
    readonly w: readonly PieceSymbol[];
    readonly b: readonly PieceSymbol[];
  };
}

export class IllegalMoveError extends Error {}

const UCI_PATTERN: RegExp = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function resigningColor(record: GameRecord): Color | null {
  return record.resigned ? record.playerColor : null;
}

function replaySegment(segment: Segment): Chess {
  const chess: Chess = new Chess(segment.startFen);
  segment.sanMoves.forEach((san: string): void => {
    chess.move(san);
  });
  return chess;
}

function replayAll(segments: readonly Segment[]): readonly Chess[] {
  return segments.map(replaySegment);
}

function historyOf(segments: readonly Segment[]): readonly Move[] {
  return replayAll(segments).flatMap((chess: Chess): Move[] => chess.history({ verbose: true }));
}

function startProblems(segment: Segment): readonly PositionProblem[] {
  return segment.sanMoves.length === 0 ? positionProblems(segment.startFen) : [];
}

function lastSegment(record: GameRecord): Segment {
  return record.segments[record.segments.length - 1] as Segment;
}

function withLastSegment(record: GameRecord, segment: Segment): GameRecord {
  return { ...record, segments: [...record.segments.slice(0, -1), segment] };
}

function toMoveInput(move: Move): MoveInput {
  const input: MoveInput = { from: move.from, to: move.to };
  return move.promotion === undefined
    ? input
    : { ...input, promotion: move.promotion as PromotionPiece };
}

function capturedPieces(history: readonly Move[]): Position['capturedBy'] {
  const capturedBy: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  history.forEach((move: Move): void => {
    if (move.captured !== undefined) {
      capturedBy[move.color].push(move.captured);
    }
  });
  return capturedBy;
}

export function newGame(playerColor: Color, levelId: number): GameRecord {
  return {
    playerColor,
    levelId,
    segments: [{ startFen: START_FEN, sanMoves: [] }],
    resigned: false,
  };
}

export function isFinished(outcome: Outcome): boolean {
  return outcome.kind === 'checkmate' || outcome.kind === 'resigned' || outcome.kind === 'draw';
}

export function allMoves(record: GameRecord): readonly string[] {
  return record.segments.flatMap((segment: Segment): readonly string[] => segment.sanMoves);
}

export function outcomeOf(chess: Chess, resignedBy: Color | null): Outcome {
  if (resignedBy !== null) {
    return { kind: 'resigned', winner: opposite(resignedBy) };
  }
  if (chess.isCheckmate()) {
    return { kind: 'checkmate', winner: opposite(chess.turn()) };
  }
  if (chess.isStalemate()) {
    return { kind: 'draw', reason: 'stalemate' };
  }
  if (chess.isInsufficientMaterial()) {
    return { kind: 'draw', reason: 'insufficient-material' };
  }
  if (chess.isThreefoldRepetition()) {
    return { kind: 'draw', reason: 'threefold-repetition' };
  }
  if (chess.isDrawByFiftyMoves()) {
    return { kind: 'draw', reason: 'fifty-moves' };
  }
  return { kind: 'playing' };
}

function pausedPosition(
  record: GameRecord,
  segment: Segment,
  problems: readonly PositionProblem[],
): Position {
  return {
    fen: segment.startFen,
    turn: turnOfFen(segment.startFen),
    inCheck: false,
    outcome: { kind: 'paused', problems },
    legalMoves: [],
    lastMove: null,
    capturedBy: capturedPieces(historyOf(record.segments.slice(0, -1))),
  };
}

export function positionOf(record: GameRecord): Position {
  const segment: Segment = lastSegment(record);
  const problems: readonly PositionProblem[] = startProblems(segment);
  if (problems.length > 0) {
    return pausedPosition(record, segment, problems);
  }
  const chess: Chess = replaySegment(segment);
  const lastHistory: readonly Move[] = chess.history({ verbose: true });
  const history: readonly Move[] = [...historyOf(record.segments.slice(0, -1)), ...lastHistory];
  const last: Move | undefined = lastHistory.at(-1);
  const outcome: Outcome = outcomeOf(chess, resigningColor(record));

  return {
    fen: chess.fen(),
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    outcome,
    legalMoves: outcome.kind === 'playing' ? chess.moves({ verbose: true }).map(toMoveInput) : [],
    lastMove: last === undefined ? null : [last.from, last.to],
    capturedBy: capturedPieces(history),
  };
}

export function playMove(record: GameRecord, move: MoveInput): GameRecord {
  const segment: Segment = lastSegment(record);
  if (startProblems(segment).length > 0) {
    throw new IllegalMoveError('The board has problems: nobody can move');
  }
  const chess: Chess = replaySegment(segment);
  const outcome: Outcome = outcomeOf(chess, resigningColor(record));
  if (outcome.kind !== 'playing') {
    throw new IllegalMoveError(`The game is over: ${outcome.kind}`);
  }
  try {
    const played: Move = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    return withLastSegment(record, { ...segment, sanMoves: [...segment.sanMoves, played.san] });
  } catch (error: unknown) {
    const reason: string = error instanceof Error ? error.message : 'unknown error';
    throw new IllegalMoveError(`Illegal move ${toUci(move)}: ${reason}`);
  }
}

export function takeBack(record: GameRecord): GameRecord {
  const segment: Segment = lastSegment(record);
  const playerParity: number = turnOfFen(segment.startFen) === record.playerColor ? 0 : 1;
  const lastPly: number = segment.sanMoves.length - 1;
  const lastPlayerPly: number = lastPly % 2 === playerParity ? lastPly : lastPly - 1;
  if (lastPlayerPly < 0) {
    return record;
  }
  return {
    ...withLastSegment(record, { ...segment, sanMoves: segment.sanMoves.slice(0, lastPlayerPly) }),
    resigned: false,
  };
}

export function resign(record: GameRecord): GameRecord {
  return { ...record, resigned: true };
}

export function toUci(move: MoveInput): string {
  return `${move.from}${move.to}${move.promotion ?? ''}`;
}

export function fromUci(uci: string): MoveInput {
  const match: RegExpExecArray | null = UCI_PATTERN.exec(uci);
  if (match === null) {
    throw new Error(`Invalid UCI move: ${JSON.stringify(uci)}`);
  }
  const from: Square = match[1] as Square;
  const to: Square = match[2] as Square;
  const promotion: string | undefined = match[3];
  return promotion === undefined
    ? { from, to }
    : { from, to, promotion: promotion as PromotionPiece };
}

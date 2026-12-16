import { Chess } from 'chess.js';
import type { Color, Move, PieceSymbol } from 'chess.js';
import { chooseMove } from '../difficulty/choose-move';
import type { MoveSearcher } from '../difficulty/choose-move';
import type { Level } from '../difficulty/levels';
import { newGame, playMove, positionOf } from '../game/game';
import type { GameRecord, MoveInput, Position } from '../game/game';

export type Mover = (record: GameRecord, random: () => number) => Promise<MoveInput>;

export const MATERIAL_LEAD: number = 9;
export const LEAD_PLIES: number = 10;
export const MAX_PLIES: number = 400;

export interface SeriesScore {
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
}

const PIECE_VALUES: Readonly<Record<string, number>> = { p: 1, n: 3, b: 3, r: 5, q: 9 };

const UINT32_RANGE: number = 4294967296;

export function seededRandom(seed: number): () => number {
  let state: number = seed >>> 0;
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed: number = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32_RANGE;
  };
}

export function materialLead(fen: string): number {
  const placement: string = fen.split(' ')[0];
  let lead: number = 0;
  for (const symbol of placement) {
    const value: number | undefined = PIECE_VALUES[symbol.toLowerCase()];
    if (value !== undefined) {
      lead += symbol === symbol.toUpperCase() ? value : -value;
    }
  }
  return lead;
}

function pieceValue(piece: PieceSymbol): number {
  return PIECE_VALUES[piece] ?? 0;
}

function isUndefendedCapture(fen: string, move: Move): boolean {
  const chess: Chess = new Chess(fen);
  chess.move(move.san);
  return !chess.isAttacked(move.to, chess.turn());
}

function toInput(move: Move): MoveInput {
  const input: MoveInput = { from: move.from, to: move.to };
  return move.promotion === undefined
    ? input
    : { ...input, promotion: move.promotion as MoveInput['promotion'] };
}

function mostValuable(captures: readonly Move[]): readonly Move[] {
  const best: number = Math.max(
    ...captures.map((move: Move): number => pieceValue(move.captured as PieceSymbol)),
  );
  return captures.filter(
    (move: Move): boolean => pieceValue(move.captured as PieceSymbol) === best,
  );
}

function pickAt<T>(items: readonly T[], random: () => number): T {
  return items[Math.floor(random() * items.length)];
}

export function chooseNoviceMove(fen: string, random: () => number): MoveInput {
  const moves: Move[] = new Chess(fen).moves({ verbose: true });
  if (moves.length === 0) {
    throw new RangeError('no legal moves');
  }
  const undefended: Move[] = moves.filter(
    (move: Move): boolean => move.captured !== undefined && isUndefendedCapture(fen, move),
  );
  const pool: readonly Move[] = undefended.length > 0 ? mostValuable(undefended) : moves;
  return toInput(pickAt(pool, random));
}

export const noviceMover: Mover = (record: GameRecord, random: () => number): Promise<MoveInput> =>
  Promise.resolve(chooseNoviceMove(positionOf(record).fen, random));

export function levelMover(level: Level, searcher: MoveSearcher): Mover {
  return (record: GameRecord, random: () => number): Promise<MoveInput> =>
    chooseMove(level, positionOf(record), searcher, random);
}

function leadStreak(lead: number, color: Color, streak: number): number {
  const ahead: boolean = color === 'w' ? lead >= MATERIAL_LEAD : -lead >= MATERIAL_LEAD;
  return ahead ? streak + 1 : 0;
}

function winnerOf(position: Position): Color | 'draw' | null {
  const { outcome }: Position = position;
  if (outcome.kind === 'checkmate') {
    return outcome.winner;
  }
  return outcome.kind === 'playing' ? null : 'draw';
}

export async function playGame(
  white: Mover,
  black: Mover,
  random: () => number,
  maxPlies: number = MAX_PLIES,
): Promise<Color | 'draw'> {
  let record: GameRecord = newGame('w', 0);
  let whiteStreak: number = 0;
  let blackStreak: number = 0;

  for (let ply: number = 0; ply < maxPlies; ply++) {
    const mover: Mover = ply % 2 === 0 ? white : black;
    record = playMove(record, await mover(record, random));

    const position: Position = positionOf(record);
    const finished: Color | 'draw' | null = winnerOf(position);
    if (finished !== null) {
      return finished;
    }
    const lead: number = materialLead(position.fen);
    whiteStreak = leadStreak(lead, 'w', whiteStreak);
    blackStreak = leadStreak(lead, 'b', blackStreak);
    if (whiteStreak >= LEAD_PLIES) {
      return 'w';
    }
    if (blackStreak >= LEAD_PLIES) {
      return 'b';
    }
  }
  return 'draw';
}

function addResult(score: SeriesScore, result: 'win' | 'draw' | 'loss'): SeriesScore {
  switch (result) {
    case 'win':
      return { ...score, wins: score.wins + 1 };
    case 'draw':
      return { ...score, draws: score.draws + 1 };
    case 'loss':
      return { ...score, losses: score.losses + 1 };
  }
}

function resultFor(winner: Color | 'draw', firstColor: Color): 'win' | 'draw' | 'loss' {
  if (winner === 'draw') {
    return 'draw';
  }
  return winner === firstColor ? 'win' : 'loss';
}

export async function playSeries(
  first: Mover,
  second: Mover,
  games: number,
  random: () => number,
  onGame?: (played: number, score: SeriesScore) => void,
): Promise<SeriesScore> {
  let score: SeriesScore = { wins: 0, draws: 0, losses: 0 };
  for (let index: number = 0; index < games; index++) {
    const firstColor: Color = index % 2 === 0 ? 'w' : 'b';
    const winner: Color | 'draw' =
      firstColor === 'w'
        ? await playGame(first, second, random)
        : await playGame(second, first, random);
    score = addResult(score, resultFor(winner, firstColor));
    onGame?.(index + 1, score);
  }
  return score;
}

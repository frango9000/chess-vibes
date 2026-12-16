import { EngineError } from '../engine/uci-client';
import type { SearchRequest, SearchResult } from '../engine/uci-client';
import { fromUci } from '../game/game';
import type { MoveInput, Position } from '../game/game';
import type { Level } from './levels';

export interface MoveSearcher {
  search(request: SearchRequest): Promise<SearchResult>;
}

export const LOWER_CANDIDATE_MULTI_PV: number = 4;

function requestFor(level: Level, position: Position, multiPv: number): SearchRequest {
  return { fen: position.fen, skillLevel: level.skillLevel, multiPv, limit: level.limit };
}

function sameMove(a: MoveInput, b: MoveInput): boolean {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
}

function parseEngineMove(uci: string): MoveInput {
  try {
    return fromUci(uci);
  } catch {
    throw new EngineError(`engine sent a malformed move: ${JSON.stringify(uci)}`);
  }
}

function legalEntryFor(uci: string, legalMoves: readonly MoveInput[]): MoveInput {
  const parsed: MoveInput = parseEngineMove(uci);
  const legal: MoveInput | undefined = legalMoves.find((candidate: MoveInput): boolean =>
    sameMove(candidate, parsed),
  );
  if (legal === undefined) {
    throw new EngineError(`engine sent an illegal move: ${uci}`);
  }
  return legal;
}

function randomIndex(length: number, random: () => number): number {
  return Math.floor(random() * length);
}

async function searchLowerCandidate(
  level: Level,
  position: Position,
  searcher: MoveSearcher,
  random: () => number,
): Promise<MoveInput> {
  const result: SearchResult = await searcher.search(
    requestFor(level, position, LOWER_CANDIDATE_MULTI_PV),
  );
  if (result.candidates.length < 2) {
    return legalEntryFor(result.bestMove, position.legalMoves);
  }
  const pick: string = result.candidates[1 + randomIndex(result.candidates.length - 1, random)];
  return legalEntryFor(pick, position.legalMoves);
}

async function searchBest(
  level: Level,
  position: Position,
  searcher: MoveSearcher,
): Promise<MoveInput> {
  const result: SearchResult = await searcher.search(requestFor(level, position, 1));
  return legalEntryFor(result.bestMove, position.legalMoves);
}

export async function chooseMove(
  level: Level,
  position: Position,
  searcher: MoveSearcher,
  random: () => number,
): Promise<MoveInput> {
  if (position.legalMoves.length === 0) {
    throw new RangeError('no legal moves');
  }
  const weak: boolean = random() < level.weakMoveChance;
  if (weak && level.weakMoveKind === 'random') {
    return position.legalMoves[randomIndex(position.legalMoves.length, random)];
  }
  if (weak && level.weakMoveKind === 'lower-candidate') {
    return searchLowerCandidate(level, position, searcher, random);
  }
  return searchBest(level, position, searcher);
}

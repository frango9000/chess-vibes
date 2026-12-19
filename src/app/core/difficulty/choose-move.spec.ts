import { EngineError } from '../engine/uci-client';
import type { SearchRequest, SearchResult } from '../engine/uci-client';
import { fromUci, newGame, positionOf } from '../game/game';
import type { MoveInput, Position } from '../game/game';
import { LOWER_CANDIDATE_MULTI_PV, chooseMove } from './choose-move';
import type { MoveSearcher } from './choose-move';
import { levelById } from './levels';

const START: Position = positionOf(newGame('w', 1));
const PROMOTION_FEN: string = '8/4P2k/8/8/8/8/8/K7 w - - 0 1';

function rolls(...values: readonly number[]): () => number {
  const queue: number[] = [...values];
  return (): number => {
    const next: number | undefined = queue.shift();
    if (next === undefined) {
      throw new Error('random source exhausted');
    }
    return next;
  };
}

function searcherReturning(
  result: SearchResult,
): MoveSearcher & { search: ReturnType<typeof vi.fn> } {
  return { search: vi.fn((): Promise<SearchResult> => Promise.resolve(result)) };
}

function positionWith(fen: string, legalMoves: readonly MoveInput[]): Position {
  return { ...START, fen, legalMoves };
}

describe('chooseMove', () => {
  it('should return a random legal move without asking the engine when the roll is under the chance', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });

    const move: MoveInput = await chooseMove(levelById(1), START, searcher, rolls(0.79, 0.5));

    expect(START.legalMoves).toHaveLength(20);
    expect(move).toBe(START.legalMoves[10]);
    expect(searcher.search).not.toHaveBeenCalled();
  });

  it("should return the engine's best move when the roll reaches the chance", async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });

    const move: MoveInput = await chooseMove(levelById(1), START, searcher, rolls(0.8));

    const expected: SearchRequest = {
      fen: START.fen,
      skillLevel: 0,
      multiPv: 1,
      limit: { depth: 1 },
    };
    expect(searcher.search).toHaveBeenCalledExactlyOnceWith(expected);
    expect(move).toEqual({ from: 'e2', to: 'e4' });
  });

  it('should pick a lower-ranked candidate when the roll is under the chance on level 3', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
    });

    const move: MoveInput = await chooseMove(levelById(3), START, searcher, rolls(0.1, 0.99));

    const expected: SearchRequest = {
      fen: START.fen,
      skillLevel: 0,
      multiPv: LOWER_CANDIDATE_MULTI_PV,
      limit: { depth: 2 },
    };
    expect(LOWER_CANDIDATE_MULTI_PV).toBe(4);
    expect(searcher.search).toHaveBeenCalledExactlyOnceWith(expected);
    expect(move).toEqual({ from: 'c2', to: 'c4' });
  });

  it('should pick the first lower-ranked candidate when the second roll is zero on level 3', async () => {
    const searcher: MoveSearcher = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4', 'd2d4', 'g1f3', 'c2c4'],
    });

    const move: MoveInput = await chooseMove(levelById(3), START, searcher, rolls(0.1, 0));

    expect(move).toEqual({ from: 'd2', to: 'd4' });
  });

  it('should return the best move when only one candidate exists on a lower-candidate level', async () => {
    const searcher: MoveSearcher = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });

    const move: MoveInput = await chooseMove(levelById(3), START, searcher, rolls(0.1));

    expect(move).toEqual({ from: 'e2', to: 'e4' });
  });

  it('should search with one line when the roll reaches the chance on a lower-candidate level', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });

    await chooseMove(levelById(3), START, searcher, rolls(0.25));

    const request: SearchRequest = searcher.search.mock.calls[0][0] as SearchRequest;
    expect(request.multiPv).toBe(1);
  });

  it('should never weaken the move when the level has no weak move kind', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'g1f3',
      candidates: ['g1f3'],
    });

    const move: MoveInput = await chooseMove(levelById(5), START, searcher, rolls(0));

    const request: SearchRequest = searcher.search.mock.calls[0][0] as SearchRequest;
    expect(request).toEqual({ fen: START.fen, skillLevel: 7, multiPv: 1, limit: { depth: 6 } });
    expect(move).toEqual({ from: 'g1', to: 'f3' });
  });

  it('should ask with a move time limit when the level uses one', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });

    await chooseMove(levelById(7), START, searcher, rolls(0.5));

    const request: SearchRequest = searcher.search.mock.calls[0][0] as SearchRequest;
    expect(request.limit).toEqual({ moveTimeMs: 500 });
    expect(request.skillLevel).toBe(17);
  });

  it("should throw EngineError when the engine's move is not legal", async () => {
    const searcher: MoveSearcher = searcherReturning({ bestMove: 'e2e5', candidates: ['e2e5'] });

    const result: Promise<MoveInput> = chooseMove(levelById(5), START, searcher, rolls(0.5));

    await expect(result).rejects.toBeInstanceOf(EngineError);
  });

  it('should throw EngineError when the engine sends a malformed move', async () => {
    const searcher: MoveSearcher = searcherReturning({ bestMove: 'nonsense', candidates: [] });

    const result: Promise<MoveInput> = chooseMove(levelById(5), START, searcher, rolls(0.5));

    await expect(result).rejects.toBeInstanceOf(EngineError);
  });

  it('should throw EngineError when the chosen lower candidate is not legal', async () => {
    const searcher: MoveSearcher = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4', 'a1a8'],
    });

    const result: Promise<MoveInput> = chooseMove(levelById(3), START, searcher, rolls(0.1, 0.5));

    await expect(result).rejects.toBeInstanceOf(EngineError);
  });

  it('should return the matching legal entry when the engine promotes a pawn', async () => {
    const legal: MoveInput = { from: 'e7', to: 'e8', promotion: 'q' };
    const position: Position = positionWith(PROMOTION_FEN, [
      { from: 'a1', to: 'a2' },
      { from: 'e7', to: 'e8', promotion: 'r' },
      legal,
    ]);
    const searcher: MoveSearcher = searcherReturning({
      bestMove: 'e7e8q',
      candidates: ['e7e8q'],
    });

    const move: MoveInput = await chooseMove(levelById(5), position, searcher, rolls(0.5));

    expect(move).toBe(legal);
    expect(move).toEqual(fromUci('e7e8q'));
  });

  it('should throw EngineError when the engine omits the promotion piece', async () => {
    const position: Position = positionWith(PROMOTION_FEN, [
      { from: 'e7', to: 'e8', promotion: 'q' },
    ]);
    const searcher: MoveSearcher = searcherReturning({ bestMove: 'e7e8', candidates: ['e7e8'] });

    const result: Promise<MoveInput> = chooseMove(levelById(5), position, searcher, rolls(0.5));

    await expect(result).rejects.toBeInstanceOf(EngineError);
  });

  it('should throw RangeError when there are no legal moves', async () => {
    const searcher: MoveSearcher & { search: ReturnType<typeof vi.fn> } = searcherReturning({
      bestMove: 'e2e4',
      candidates: ['e2e4'],
    });
    const finished: Position = positionWith(START.fen, []);

    const result: Promise<MoveInput> = chooseMove(levelById(1), finished, searcher, rolls(0.1));

    await expect(result).rejects.toThrow(RangeError);
    await expect(result).rejects.toThrow('no legal moves');
    expect(searcher.search).not.toHaveBeenCalled();
  });

  it('should pass on the search failure when the engine rejects', async () => {
    const failure: EngineError = new EngineError('engine failed');
    const searcher: MoveSearcher = {
      search: (): Promise<SearchResult> => Promise.reject(failure),
    };

    const result: Promise<MoveInput> = chooseMove(levelById(5), START, searcher, rolls(0.5));

    await expect(result).rejects.toBe(failure);
  });
});

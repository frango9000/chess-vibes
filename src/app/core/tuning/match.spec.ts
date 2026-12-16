import { allMoves, fromUci, newGame, positionOf, toUci } from '../game/game';
import type { GameRecord, MoveInput } from '../game/game';
import {
  LEAD_PLIES,
  MATERIAL_LEAD,
  MAX_PLIES,
  chooseNoviceMove,
  materialLead,
  noviceMover,
  playGame,
  playSeries,
  seededRandom,
} from './match';
import type { Mover, SeriesScore } from './match';

const START_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NO_BLACK_QUEEN_FEN: string = 'rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const QUEEN_OR_PAWN_FEN: string = 'q7/7k/8/8/R3p3/8/8/6K1 w - - 0 1';
const DEFENDED_QUEEN_OR_PAWN_FEN: string = 'qr6/7k/8/8/R6p/8/8/6K1 w - - 0 1';
const ONLY_DEFENDED_CAPTURE_FEN: string = 'qr6/7k/8/8/R7/8/8/6K1 w - - 0 1';

function scripted(moves: readonly string[]): Mover {
  return (record: GameRecord): Promise<MoveInput> => {
    const uci: string | undefined = moves[Math.floor(allMoves(record).length / 2)];
    if (uci === undefined) {
      return Promise.reject(new Error(`script ran out at ply ${allMoves(record).length}`));
    }
    return Promise.resolve(fromUci(uci));
  };
}

function counting(inner: Mover, calls: { count: number }): Mover {
  return (record: GameRecord, random: () => number): Promise<MoveInput> => {
    calls.count += 1;
    return inner(record, random);
  };
}

function foolsMateMover(record: GameRecord): Promise<MoveInput> {
  const whiteMoves: readonly string[] = ['f2f3', 'g2g4'];
  const blackMoves: readonly string[] = ['e7e5', 'd8h4'];
  const ply: number = allMoves(record).length;
  const script: readonly string[] = ply % 2 === 0 ? whiteMoves : blackMoves;
  return Promise.resolve(fromUci(script[Math.floor(ply / 2)]));
}

function shuffler(out: string, back: string): Mover {
  return (record: GameRecord): Promise<MoveInput> =>
    Promise.resolve(fromUci(Math.floor(allMoves(record).length / 2) % 2 === 0 ? out : back));
}

function knightShuffler(record: GameRecord): Promise<MoveInput> {
  const ply: number = allMoves(record).length;
  const [out, back]: readonly string[] = ply % 2 === 0 ? ['g1f3', 'f3g1'] : ['g8f6', 'f6g8'];
  return Promise.resolve(fromUci(Math.floor(ply / 2) % 2 === 0 ? out : back));
}

const NEVER_USED: () => number = (): number => 0.5;

describe('constants', () => {
  it('should use a nine point lead held for ten plies and a four hundred ply cap when playing', () => {
    expect(MATERIAL_LEAD).toBe(9);
    expect(LEAD_PLIES).toBe(10);
    expect(MAX_PLIES).toBe(400);
  });
});

describe('seededRandom', () => {
  it('should return the same sequence twice when the seed is the same', () => {
    const first: () => number = seededRandom(1);
    const second: () => number = seededRandom(1);

    const a: number[] = [first(), first(), first(), first()];
    const b: number[] = [second(), second(), second(), second()];

    expect(a).toEqual(b);
  });

  it('should return a different sequence when the seed differs', () => {
    const a: number = seededRandom(1)();
    const b: number = seededRandom(2)();

    expect(a).not.toBe(b);
  });

  it('should stay in the half open interval from 0 to 1 when drawing many values', () => {
    const random: () => number = seededRandom(7);

    const values: number[] = Array.from({ length: 1000 }, (): number => random());

    expect(values.every((value: number): boolean => value >= 0 && value < 1)).toBe(true);
  });
});

describe('materialLead', () => {
  it('should be zero when the position is the start position', () => {
    expect(materialLead(START_FEN)).toBe(0);
  });

  it('should be nine when Black has no queen', () => {
    expect(materialLead(NO_BLACK_QUEEN_FEN)).toBe(9);
  });

  it('should be negative when White is behind', () => {
    expect(materialLead('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1')).toBe(-9);
  });

  it('should count pawns one, knights and bishops three and rooks five when summing', () => {
    expect(materialLead('4k3/8/8/8/8/8/PNBR4/4K3 w - - 0 1')).toBe(12);
  });
});

describe('chooseNoviceMove', () => {
  it('should take the undefended queen rather than the undefended pawn when both can be taken', () => {
    const picks: string[] = [0, 0.5, 0.99].map((value: number): string =>
      toUci(chooseNoviceMove(QUEEN_OR_PAWN_FEN, (): number => value)),
    );

    expect(picks).toEqual(['a4a8', 'a4a8', 'a4a8']);
  });

  it('should not take a defended piece when an undefended one is available', () => {
    const picks: string[] = [0, 0.5, 0.99].map((value: number): string =>
      toUci(chooseNoviceMove(DEFENDED_QUEEN_OR_PAWN_FEN, (): number => value)),
    );

    expect(picks).toEqual(['a4h4', 'a4h4', 'a4h4']);
  });

  it('should play a random legal move when every capture is of a defended piece', () => {
    const low: string = toUci(chooseNoviceMove(ONLY_DEFENDED_CAPTURE_FEN, (): number => 0));
    const high: string = toUci(chooseNoviceMove(ONLY_DEFENDED_CAPTURE_FEN, (): number => 0.99));

    expect(low).not.toBe(high);
    expect(low).not.toBe('a4a8');
    expect(high).not.toBe('a4a8');
  });

  it('should throw RangeError when the side to move has no legal move', () => {
    const mated: string = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

    expect((): MoveInput => chooseNoviceMove(mated, NEVER_USED)).toThrow(RangeError);
  });
});

describe('noviceMover', () => {
  it('should return a legal move when asked for the first move of a game', async () => {
    const record: GameRecord = newGame('w', 0);

    const move: MoveInput = await noviceMover(record, seededRandom(3));

    const legal: string[] = positionOf(record).legalMoves.map(toUci);
    expect(legal).toContain(toUci(move));
  });
});

describe('playGame', () => {
  it('should return the winner when the game ends in checkmate', async () => {
    const result: Awaited<ReturnType<typeof playGame>> = await playGame(
      foolsMateMover,
      foolsMateMover,
      NEVER_USED,
    );

    expect(result).toBe('b');
  });

  it('should return draw when the same position occurs three times', async () => {
    const calls: { count: number } = { count: 0 };
    const white: Mover = counting(shuffler('g1f3', 'f3g1'), calls);
    const black: Mover = shuffler('g8f6', 'f6g8');

    const result: Awaited<ReturnType<typeof playGame>> = await playGame(white, black, NEVER_USED);

    expect(result).toBe('draw');
    expect(calls.count).toBe(4);
  });

  it('should give White the win when White stays nine points ahead for ten plies in a row', async () => {
    const calls: { count: number } = { count: 0 };
    const white: Mover = counting(
      scripted(['e2e4', 'g1f3', 'f3h4', 'h4f5', 'f5g3', 'g3e2', 'e2c3']),
      calls,
    );
    const black: Mover = scripted(['e7e5', 'd8h4', 'g8f6', 'b8c6', 'c6b8', 'b8c6', 'c6b8']);

    const result: Awaited<ReturnType<typeof playGame>> = await playGame(white, black, NEVER_USED);

    expect(result).toBe('w');
    expect(calls.count).toBe(7);
  });

  it('should give Black the win when Black stays nine points ahead for ten plies in a row', async () => {
    const calls: { count: number } = { count: 0 };
    const white: Mover = counting(
      scripted(['e2e4', 'd1h5', 'g1f3', 'b1c3', 'f1c4', 'c4b5', 'b5a4']),
      calls,
    );
    const black: Mover = scripted(['g8f6', 'f6h5', 'h5f6', 'f6g8', 'g8f6', 'f6g8']);

    const result: Awaited<ReturnType<typeof playGame>> = await playGame(white, black, NEVER_USED);

    expect(result).toBe('b');
    expect(calls.count).toBe(7);
  });

  it('should start counting ten plies again when Black regains material and White restores the lead', async () => {
    const calls: { count: number } = { count: 0 };
    const white: Mover = counting(
      scripted(['e2e4', 'g1f3', 'f3h4', 'd2d4', 'd1d4', 'd4d3', 'h4f3', 'f3d2', 'd2b3']),
      calls,
    );
    const black: Mover = counting(
      scripted(['e7e5', 'd8h4', 'b8c6', 'e5d4', 'c6b8', 'b8c6', 'c6b8', 'b8c6', 'c6b8']),
      calls,
    );

    const result: Awaited<ReturnType<typeof playGame>> = await playGame(white, black, NEVER_USED);

    expect(result).toBe('w');
    expect(calls.count).toBe(18);
  });

  it('should return draw when the game reaches the ply cap', async () => {
    const white: Mover = scripted(['g1f3', 'b1c3', 'e2e3']);
    const black: Mover = scripted(['g8f6', 'b8c6', 'e7e6']);

    const result: Awaited<ReturnType<typeof playGame>> = await playGame(
      white,
      black,
      NEVER_USED,
      6,
    );

    expect(result).toBe('draw');
  });
});

describe('playSeries', () => {
  it('should give first White in even numbered games and Black in odd ones when alternating', async () => {
    const score: SeriesScore = await playSeries(foolsMateMover, foolsMateMover, 3, NEVER_USED);

    expect(score).toEqual({ wins: 1, draws: 0, losses: 2 });
  });

  it('should count draws separately when games are drawn', async () => {
    const score: SeriesScore = await playSeries(knightShuffler, knightShuffler, 2, NEVER_USED);

    expect(score).toEqual({ wins: 0, draws: 2, losses: 0 });
  });

  it('should report progress after each game when a listener is given', async () => {
    const seen: number[] = [];

    await playSeries(foolsMateMover, foolsMateMover, 3, NEVER_USED, (played: number): void => {
      seen.push(played);
    });

    expect(seen).toEqual([1, 2, 3]);
  });
});

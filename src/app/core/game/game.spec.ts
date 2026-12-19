import { Chess } from 'chess.js';
import type { Color, Square } from 'chess.js';
import {
  IllegalMoveError,
  START_FEN,
  allMoves,
  fromUci,
  isFinished,
  newGame,
  outcomeOf,
  playMove,
  positionOf,
  resign,
  takeBack,
  toUci,
} from './game';
import type { GameRecord, MoveInput, Outcome, Position, PromotionPiece, Segment } from './game';

const AFTER_E4_FEN: string = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const WITHOUT_BLACK_QUEEN_FEN: string =
  'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const QUEEN_TRADE_FEN: string = '4k3/8/8/3q4/8/8/8/3QK3 w - - 0 1';

function withSan(sanMoves: readonly string[], playerColor: Color = 'w'): GameRecord {
  return { ...newGame(playerColor, 3), segments: [{ startFen: START_FEN, sanMoves }] };
}

function withSegments(segments: GameRecord['segments'], playerColor: Color = 'w'): GameRecord {
  return { ...newGame(playerColor, 3), segments };
}

function chessFrom(sanMoves: readonly string[]): Chess {
  const chess: Chess = new Chess();
  sanMoves.forEach((san: string): void => {
    chess.move(san);
  });
  return chess;
}

function movesBetween(position: Position, from: Square, to: Square): readonly MoveInput[] {
  return position.legalMoves.filter(
    (move: MoveInput): boolean => move.from === from && move.to === to,
  );
}

describe('game rules', () => {
  describe('newGame and positionOf', () => {
    it('should report the start position when a game has just begun', () => {
      const position: Position = positionOf(newGame('w', 3));

      expect(position.turn).toBe('w');
      expect(position.legalMoves).toHaveLength(20);
      expect(position.outcome).toEqual({ kind: 'playing' });
      expect(position.lastMove).toBeNull();
      expect(position.inCheck).toBe(false);
      expect(position.capturedBy).toEqual({ w: [], b: [] });
    });

    it('should store the player colour and level when a game is created', () => {
      const record: GameRecord = newGame('b', 7);

      expect(record).toEqual({
        playerColor: 'b',
        levelId: 7,
        segments: [{ startFen: START_FEN, sanMoves: [] }],
        resigned: false,
      });
    });

    it('should start a new game with one segment from the standard position when created', () => {
      const record: GameRecord = newGame('w', 3);

      expect(START_FEN).toBe('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
      expect(record.segments).toEqual([{ startFen: START_FEN, sanMoves: [] }]);
    });

    it('should replay each segment from its own start when a game has several segments', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
        { startFen: WITHOUT_BLACK_QUEEN_FEN, sanMoves: ['Nf3'] },
      ]);

      const position: Position = positionOf(record);

      expect(position.fen).toBe('rnb1kbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
      expect(position.lastMove).toEqual(['g1', 'f3']);
    });

    it('should count captures from every segment when building the position', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'd5', 'exd5'] },
        { startFen: QUEEN_TRADE_FEN, sanMoves: ['Qxd5'] },
      ]);

      const position: Position = positionOf(record);

      expect(position.capturedBy).toEqual({ w: ['p', 'q'], b: [] });
    });

    it('should report the last move squares when moves were played', () => {
      const position: Position = positionOf(withSan(['e4', 'e5', 'Nf3']));

      expect(position.lastMove).toEqual(['g1', 'f3']);
      expect(position.turn).toBe('b');
    });

    it('should report check when the side to move is attacked', () => {
      const position: Position = positionOf(withSan(['e4', 'f6', 'Qh5+']));

      expect(position.inCheck).toBe(true);
      expect(position.outcome).toEqual({ kind: 'playing' });
    });
  });

  describe('playMove', () => {
    it('should append the san and leave the input unchanged when the move is legal', () => {
      const record: GameRecord = newGame('w', 3);

      const next: GameRecord = playMove(record, { from: 'e2', to: 'e4' });

      expect(allMoves(next)).toEqual(['e4']);
      expect(allMoves(record)).toEqual([]);
      expect(next).not.toBe(record);
    });

    it('should throw IllegalMoveError when the move is illegal', () => {
      const record: GameRecord = newGame('w', 3);

      expect(() => playMove(record, { from: 'e2', to: 'e5' })).toThrow(IllegalMoveError);
    });

    it('should throw IllegalMoveError when a promotion piece is missing', () => {
      const record: GameRecord = withSan(['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6']);

      expect(() => playMove(record, { from: 'g7', to: 'g8' })).toThrow(IllegalMoveError);
    });

    it('should throw IllegalMoveError when a draw has been declared', () => {
      const record: GameRecord = withSan(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);

      expect(() => playMove(record, { from: 'e2', to: 'e4' })).toThrow(IllegalMoveError);
    });

    it('should throw IllegalMoveError when the player has resigned', () => {
      const record: GameRecord = resign(newGame('w', 3));

      expect(() => playMove(record, { from: 'e2', to: 'e4' })).toThrow(IllegalMoveError);
    });

    it('should append the promotion san when a promotion piece is given', () => {
      const record: GameRecord = withSan(['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6']);

      const next: GameRecord = playMove(record, { from: 'g7', to: 'g8', promotion: 'q' });

      expect(allMoves(next).at(-1)).toBe('g8=Q+');
    });

    it('should append to the last segment only when the game has several segments', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
        { startFen: WITHOUT_BLACK_QUEEN_FEN, sanMoves: [] },
      ]);

      const next: GameRecord = playMove(record, { from: 'g1', to: 'f3' });

      expect(next.segments.map((segment: Segment): readonly string[] => segment.sanMoves)).toEqual([
        ['e4', 'e5'],
        ['Nf3'],
      ]);
      expect(record.segments[1]?.sanMoves).toEqual([]);
    });
  });

  describe('outcomeOf', () => {
    it("should report checkmate for black when fool's mate is played", () => {
      const position: Position = positionOf(withSan(['f3', 'e5', 'g4', 'Qh4#']));

      expect(position.outcome).toEqual({ kind: 'checkmate', winner: 'b' });
      expect(position.legalMoves).toHaveLength(0);
    });

    it('should report stalemate when the side to move has no legal move and is not in check', () => {
      const chess: Chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');

      expect(outcomeOf(chess, null)).toEqual({ kind: 'draw', reason: 'stalemate' });
    });

    it('should report insufficient material when neither side can mate', () => {
      const chess: Chess = new Chess('k7/8/n7/8/8/8/8/7K b - - 0 1');

      expect(outcomeOf(chess, null)).toEqual({ kind: 'draw', reason: 'insufficient-material' });
    });

    it('should report the fifty-move draw when the halfmove clock reaches 100', () => {
      const chess: Chess = new Chess('8/8/8/8/8/4k3/8/R3K3 w - - 100 80');

      expect(outcomeOf(chess, null)).toEqual({ kind: 'draw', reason: 'fifty-moves' });
    });

    it('should report threefold repetition when a position occurs three times', () => {
      const chess: Chess = chessFrom(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);

      expect(outcomeOf(chess, null)).toEqual({ kind: 'draw', reason: 'threefold-repetition' });
    });

    it('should list no legal moves when a draw has been declared', () => {
      const position: Position = positionOf(
        withSan(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']),
      );

      expect(position.outcome).toEqual({ kind: 'draw', reason: 'threefold-repetition' });
      expect(position.legalMoves).toEqual([]);
    });

    it('should list no legal moves when the player has resigned', () => {
      const position: Position = positionOf(resign(withSan(['e4', 'e5'])));

      expect(position.legalMoves).toEqual([]);
    });

    it('should report playing when the game is still open', () => {
      expect(outcomeOf(new Chess(), null)).toEqual({ kind: 'playing' });
    });

    it('should name the other colour the winner when a colour resigned', () => {
      const white: Outcome = outcomeOf(new Chess(), 'w');
      const black: Outcome = outcomeOf(new Chess(), 'b');

      expect(white).toEqual({ kind: 'resigned', winner: 'b' });
      expect(black).toEqual({ kind: 'resigned', winner: 'w' });
    });

    it('should prefer resignation when the position is already drawn', () => {
      const chess: Chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');

      expect(outcomeOf(chess, 'b')).toEqual({ kind: 'resigned', winner: 'w' });
    });
  });

  describe('special moves', () => {
    it('should remove the captured pawn and record it when en passant is played', () => {
      const position: Position = positionOf(withSan(['e4', 'a6', 'e5', 'd5', 'exd6']));

      expect(position.fen.split(' ')[0]?.split('/')[3]).toBe('8');
      expect(position.capturedBy.w).toEqual(['p']);
      expect(position.capturedBy.b).toEqual([]);
    });

    it('should move the rook next to the king when castling kingside', () => {
      const position: Position = positionOf(
        withSan(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'O-O']),
      );

      expect(position.fen.split(' ')[0]?.split('/')[7]).toBe('RNBQ1RK1');
    });

    it('should list one move per promotion piece when a pawn can promote', () => {
      const position: Position = positionOf(
        withSan(['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6']),
      );

      const pieces: PromotionPiece[] = ['q', 'r', 'b', 'n'];
      const expectedTo = (to: Square): MoveInput[] =>
        pieces.map((promotion: PromotionPiece): MoveInput => ({ from: 'g7', to, promotion }));
      expect(movesBetween(position, 'g7', 'g8')).toHaveLength(4);
      expect(movesBetween(position, 'g7', 'g8')).toEqual(expect.arrayContaining(expectedTo('g8')));
      expect(movesBetween(position, 'g7', 'h8')).toHaveLength(4);
      expect(movesBetween(position, 'g7', 'h8')).toEqual(expect.arrayContaining(expectedTo('h8')));
    });

    it('should credit each side with the pieces it captured when captures happen', () => {
      const position: Position = positionOf(withSan(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxg2']));

      expect(position.capturedBy.w).toEqual(['p']);
      expect(position.capturedBy.b).toEqual(['p', 'p']);
    });
  });

  describe('takeBack', () => {
    it('should remove the last two moves when it is the player turn', () => {
      const record: GameRecord = withSan(['e4', 'e5', 'Nf3', 'Nc6']);

      const next: GameRecord = takeBack(record);

      expect(allMoves(next)).toEqual(['e4', 'e5']);
      expect(allMoves(record)).toHaveLength(4);
    });

    it('should remove one move when the player just gave checkmate', () => {
      const record: GameRecord = withSan(['f3', 'e5', 'g4', 'Qh4#'], 'b');

      const next: GameRecord = takeBack(record);

      expect(allMoves(next)).toEqual(['f3', 'e5', 'g4']);
    });

    it('should remove only the player move when the computer has not replied yet', () => {
      const record: GameRecord = withSan(['e4', 'e5', 'Nf3'], 'w');

      const next: GameRecord = takeBack(record);

      expect(allMoves(next)).toEqual(['e4', 'e5']);
    });

    it('should return the same record when the player has not moved yet', () => {
      const record: GameRecord = withSan(['e4'], 'b');

      const next: GameRecord = takeBack(record);

      expect(next).toBe(record);
    });

    it('should return the same record when no move was played', () => {
      const record: GameRecord = newGame('w', 3);

      expect(takeBack(record)).toBe(record);
    });

    it('should clear resigned when a move is taken back', () => {
      const record: GameRecord = resign(withSan(['e4', 'e5', 'Nf3', 'Nc6']));

      const next: GameRecord = takeBack(record);

      expect(next.resigned).toBe(false);
      expect(allMoves(next)).toEqual(['e4', 'e5']);
    });

    it("should keep the computer's first move when taking back in a segment that starts with the computer", () => {
      const record: GameRecord = withSegments(
        [{ startFen: AFTER_E4_FEN, sanMoves: ['e5', 'Nf3', 'Nc6'] }],
        'w',
      );

      const next: GameRecord = takeBack(record);
      const again: GameRecord = takeBack(next);

      expect(next.segments[0]?.sanMoves).toEqual(['e5']);
      expect(again).toBe(next);
    });

    it('should not take back across a segment boundary when the last segment has no moves', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
        { startFen: WITHOUT_BLACK_QUEEN_FEN, sanMoves: [] },
      ]);

      const next: GameRecord = takeBack(record);

      expect(next).toBe(record);
      expect(positionOf(record).lastMove).toBeNull();
    });

    it('should leave earlier segments untouched when taking back in the last segment', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
        { startFen: WITHOUT_BLACK_QUEEN_FEN, sanMoves: ['Nf3', 'Nc6'] },
      ]);

      const next: GameRecord = takeBack(record);

      expect(next.segments.map((segment: Segment): readonly string[] => segment.sanMoves)).toEqual([
        ['e4', 'e5'],
        [],
      ]);
    });
  });

  describe('paused boards', () => {
    const NO_WHITE_KING_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w kq - 0 1';
    const paused: GameRecord = withSegments([{ startFen: NO_WHITE_KING_FEN, sanMoves: [] }]);

    it('should pause without calling chess.js when the king is missing', () => {
      const position: Position = positionOf(paused);

      expect(position.outcome).toEqual({
        kind: 'paused',
        problems: [{ kind: 'missing-king', color: 'w' }],
      });
      expect(position.legalMoves).toEqual([]);
      expect(position.fen).toBe(NO_WHITE_KING_FEN);
      expect(position.turn).toBe('w');
      expect(position.inCheck).toBe(false);
      expect(position.lastMove).toBeNull();
    });

    it('should take the turn from the start position when the board is paused', () => {
      const record: GameRecord = withSegments([
        { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR b kq - 0 1', sanMoves: [] },
      ]);

      expect(positionOf(record).turn).toBe('b');
    });

    it('should keep captures of earlier segments when the board is paused', () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'd5', 'exd5'] },
        { startFen: NO_WHITE_KING_FEN, sanMoves: [] },
      ]);

      expect(positionOf(record).capturedBy).toEqual({ w: ['p'], b: [] });
    });

    it('should refuse a move on a paused board', () => {
      expect(() => playMove(paused, { from: 'e2', to: 'e4' })).toThrow(IllegalMoveError);
    });

    it('should report paused rather than resigned when a paused board was resigned', () => {
      expect(positionOf(resign(paused)).outcome.kind).toBe('paused');
    });
  });

  describe('isFinished', () => {
    it.each<[Outcome, boolean]>([
      [{ kind: 'playing' }, false],
      [{ kind: 'paused', problems: [{ kind: 'missing-king', color: 'w' }] }, false],
      [{ kind: 'checkmate', winner: 'w' }, true],
      [{ kind: 'resigned', winner: 'b' }, true],
      [{ kind: 'draw', reason: 'stalemate' }, true],
    ])('should classify %j as finished=%s', (outcome: Outcome, finished: boolean) => {
      expect(isFinished(outcome)).toBe(finished);
    });
  });

  describe('allMoves', () => {
    it("should list every segment's moves in order when asked for all moves", () => {
      const record: GameRecord = withSegments([
        { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
        { startFen: WITHOUT_BLACK_QUEEN_FEN, sanMoves: ['Nf3', 'Nc6'] },
      ]);

      expect(allMoves(record)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
    });
  });

  describe('resign', () => {
    it('should report the computer as winner when the player resigns', () => {
      const record: GameRecord = resign(withSan(['e4', 'e5'], 'w'));

      expect(record.resigned).toBe(true);
      expect(positionOf(record).outcome).toEqual({ kind: 'resigned', winner: 'b' });
    });

    it('should report white as winner when a black player resigns', () => {
      const record: GameRecord = resign(newGame('b', 3));

      expect(positionOf(record).outcome).toEqual({ kind: 'resigned', winner: 'w' });
    });

    it('should leave the input record unchanged when resigning', () => {
      const record: GameRecord = newGame('w', 3);

      resign(record);

      expect(record.resigned).toBe(false);
    });
  });

  describe('uci conversion', () => {
    it('should format a promotion move when converting to uci', () => {
      expect(toUci({ from: 'e7', to: 'e8', promotion: 'q' })).toBe('e7e8q');
    });

    it('should format a plain move when converting to uci', () => {
      expect(toUci({ from: 'g1', to: 'f3' })).toBe('g1f3');
    });

    it('should reverse toUci when parsing a promotion move', () => {
      expect(fromUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    });

    it('should omit the promotion key when parsing a plain move', () => {
      expect(fromUci('g1f3')).toEqual({ from: 'g1', to: 'f3' });
    });

    it.each(['', 'e2', 'e2e', 'e2e9', 'i2e4', 'e2e4k', 'e2e4qq', '(none)', 'E2E4', ' e2e4'])(
      'should throw when the uci string is %j',
      (uci: string) => {
        expect(() => fromUci(uci)).toThrow();
      },
    );
  });
});

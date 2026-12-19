import { START_FEN, newGame, positionOf, resign } from './game';
import type { GameRecord, Segment } from './game';
import { editSquare } from './edit';

const AFTER_E4_E5: GameRecord = {
  ...newGame('w', 1),
  segments: [{ startFen: START_FEN, sanMoves: ['e4', 'e5'] }],
};

function startsOf(record: GameRecord): readonly string[] {
  return record.segments.map((segment: Segment): string => segment.startFen);
}

describe('editSquare', () => {
  it('should change the empty first segment when editing before any move', () => {
    const record: GameRecord = editSquare(newGame('w', 1), 'e2', null);

    expect(startsOf(record)).toEqual(['rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1']);
  });

  it('should open a new segment when editing after moves', () => {
    const record: GameRecord = editSquare(AFTER_E4_E5, 'd8', null);

    expect(record.segments).toEqual([
      { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
      { startFen: 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', sanMoves: [] },
    ]);
  });

  it('should change the last segment start when it has no moves yet', () => {
    const edited: GameRecord = editSquare(AFTER_E4_E5, 'd8', null);

    const record: GameRecord = editSquare(edited, 'd1', null);

    expect(record.segments).toHaveLength(2);
    expect(record.segments[1]?.startFen).toBe(
      'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 0 2',
    );
  });

  it('should keep the side to move when editing after a move', () => {
    const record: GameRecord = editSquare(
      { ...newGame('w', 1), segments: [{ startFen: START_FEN, sanMoves: ['e4'] }] },
      'a7',
      null,
    );

    expect(positionOf(record).turn).toBe('b');
  });

  it('should drop the en passant square and reset the half-move count when editing', () => {
    const afterDoublePush: GameRecord = {
      ...newGame('w', 1),
      segments: [{ startFen: START_FEN, sanMoves: ['Nf3', 'Nf6', 'e4', 'e5', 'd4'] }],
    };

    const record: GameRecord = editSquare(afterDoublePush, 'a7', null);

    expect(record.segments[1]?.startFen).toBe(
      'rnbqkb1r/1ppp1ppp/5n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq - 0 3',
    );
  });

  it('should drop a castling right for good when its rook leaves', () => {
    const rookGone: GameRecord = editSquare(newGame('w', 1), 'h1', null);

    const rookBack: GameRecord = editSquare(rookGone, 'h1', { color: 'w', type: 'r' });

    expect(rookGone.segments[0]?.startFen).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBN1 w Qkq - 0 1',
    );
    expect(rookBack.segments[0]?.startFen).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w Qkq - 0 1',
    );
  });

  it('should drop both rights of a side when its king leaves', () => {
    const record: GameRecord = editSquare(newGame('w', 1), 'e8', null);

    expect(record.segments[0]?.startFen).toBe(
      'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1',
    );
  });

  it('should show a dash when no castling right is left', () => {
    const noWhiteRights: GameRecord = editSquare(newGame('w', 1), 'e1', null);

    const record: GameRecord = editSquare(noWhiteRights, 'e8', null);

    expect(record.segments[0]?.startFen).toBe(
      'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w - - 0 1',
    );
  });

  it('should not grant a castling right when the pieces stand on their squares but it was gone', () => {
    const start: GameRecord = {
      ...newGame('w', 1),
      segments: [{ startFen: 'r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1', sanMoves: [] }],
    };

    const record: GameRecord = editSquare(start, 'd4', { color: 'w', type: 'n' });

    expect(record.segments[0]?.startFen).toBe('r3k2r/8/8/8/3N4/8/8/R3K2R w - - 0 1');
  });

  it('should ignore an edit that changes nothing', () => {
    const record: GameRecord = newGame('w', 1);

    const edited: GameRecord = editSquare(record, 'e2', { color: 'w', type: 'p' });

    expect(edited).toBe(record);
  });

  it('should ignore emptying a square that is already empty', () => {
    const edited: GameRecord = editSquare(AFTER_E4_E5, 'e3', null);

    expect(edited).toBe(AFTER_E4_E5);
  });

  it('should clear a resignation when the board is edited', () => {
    const edited: GameRecord = editSquare(resign(AFTER_E4_E5), 'd8', null);

    expect(edited.resigned).toBe(false);
  });

  it('should leave the input record unchanged when editing', () => {
    const before: string = JSON.stringify(AFTER_E4_E5);

    editSquare(AFTER_E4_E5, 'd8', null);

    expect(JSON.stringify(AFTER_E4_E5)).toBe(before);
  });

  it('should build a paused board when the edit breaks the position', () => {
    const record: GameRecord = editSquare(newGame('w', 1), 'e8', null);

    expect(positionOf(record).outcome).toEqual({
      kind: 'paused',
      problems: [{ kind: 'missing-king', color: 'b' }],
    });
  });

  it('should edit a paused board when the edit fixes it', () => {
    const broken: GameRecord = editSquare(newGame('w', 1), 'e8', null);

    const fixed: GameRecord = editSquare(broken, 'e8', { color: 'b', type: 'k' });

    expect(positionOf(fixed).outcome).toEqual({ kind: 'playing' });
  });

  it('should end the game when an edit makes checkmate', () => {
    const start: GameRecord = {
      ...newGame('w', 1),
      segments: [{ startFen: 'k7/8/1K6/8/8/8/8/8 b - - 0 1', sanMoves: [] }],
    };

    const record: GameRecord = editSquare(start, 'b7', { color: 'w', type: 'q' });

    expect(positionOf(record).outcome).toEqual({ kind: 'checkmate', winner: 'w' });
  });

  it('should not count pieces removed by an edit as captures when editing', () => {
    const record: GameRecord = editSquare(AFTER_E4_E5, 'd8', null);

    expect(positionOf(record).capturedBy).toEqual({ w: [], b: [] });
  });
});

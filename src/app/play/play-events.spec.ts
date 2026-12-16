import { START_FEN, newGame, playMove, positionOf, resign } from '../core/game/game';
import type { GameRecord, MoveInput } from '../core/game/game';
import { editSquare } from '../core/game/edit';
import { gameEnded, soundForChange } from './play-events';
import type { Snapshot } from './play-events';

function snapshot(record: GameRecord): Snapshot {
  return { record, position: positionOf(record) };
}

function played(record: GameRecord, move: MoveInput): GameRecord {
  return playMove(record, move);
}

const opening: GameRecord = {
  ...newGame('w', 3),
  segments: [{ startFen: START_FEN, sanMoves: ['e4', 'e5'] }],
};

describe('soundForChange', () => {
  it('should return no sound when there is no earlier position', () => {
    expect(soundForChange(null, snapshot(opening))).toBeNull();
  });

  it('should return no sound when the position did not change', () => {
    expect(soundForChange(snapshot(opening), snapshot(opening))).toBeNull();
  });

  it('should return move when a quiet move was added', () => {
    const next: GameRecord = played(opening, { from: 'g1', to: 'f3' });

    expect(soundForChange(snapshot(opening), snapshot(next))).toBe('move');
  });

  it('should return no sound when moves were taken back', () => {
    const earlier: GameRecord = { ...opening, segments: [{ startFen: START_FEN, sanMoves: [] }] };

    expect(soundForChange(snapshot(opening), snapshot(earlier))).toBeNull();
  });

  it('should return game over when the player resigned', () => {
    expect(soundForChange(snapshot(opening), snapshot(resign(opening)))).toBe('game-over');
  });

  it('should prefer capture over check when the capture also gives check', () => {
    const moves: readonly string[] = ['e4', 'f5', 'Qh5+', 'g6', 'Qxg6+'];
    const before: GameRecord = {
      ...newGame('w', 3),
      segments: [{ startFen: START_FEN, sanMoves: moves }],
    };
    const previous: GameRecord = {
      ...before,
      segments: [{ startFen: START_FEN, sanMoves: moves.slice(0, 4) }],
    };

    expect(soundForChange(snapshot(previous), snapshot(before))).toBe('capture');
  });
});

describe('soundForChange after an edit', () => {
  it('should return no sound when an edit gives check', () => {
    const checking: GameRecord = editSquare(editSquare(opening, 'd8', null), 'd2', {
      color: 'b',
      type: 'q',
    });

    expect(positionOf(checking).inCheck).toBe(true);
    expect(soundForChange(snapshot(opening), snapshot(checking))).toBeNull();
  });

  it('should return no sound when an edit pauses the board', () => {
    const broken: GameRecord = editSquare(opening, 'e8', null);

    expect(soundForChange(snapshot(opening), snapshot(broken))).toBeNull();
  });
});

describe('gameEnded', () => {
  it('should be true only when the outcome stops being playing', () => {
    expect(gameEnded(snapshot(opening), snapshot(resign(opening)))).toBe(true);
    expect(gameEnded(snapshot(resign(opening)), snapshot(resign(opening)))).toBe(false);
    expect(gameEnded(null, snapshot(resign(opening)))).toBe(false);
    expect(gameEnded(snapshot(opening), snapshot(opening))).toBe(false);
  });

  it('should not report a game end when an edit pauses the board', () => {
    const broken: GameRecord = editSquare(opening, 'e8', null);

    expect(gameEnded(snapshot(opening), snapshot(broken))).toBe(false);
  });

  it('should be false when the board is fixed after being paused', () => {
    const broken: GameRecord = editSquare(opening, 'e8', null);
    const fixed: GameRecord = editSquare(broken, 'e8', { color: 'b', type: 'k' });

    expect(gameEnded(snapshot(broken), snapshot(fixed))).toBe(false);
  });

  it('should be true when an edit makes the game end', () => {
    const open: GameRecord = {
      ...newGame('w', 3),
      segments: [{ startFen: 'k7/7p/1K5P/8/8/8/8/8 b - - 0 1', sanMoves: [] }],
    };
    const mate: GameRecord = editSquare(open, 'b7', { color: 'w', type: 'q' });

    expect(gameEnded(snapshot(open), snapshot(mate))).toBe(true);
  });
});

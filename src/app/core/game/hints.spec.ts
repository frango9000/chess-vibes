import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { newGame, positionOf } from './game';
import type { GameRecord, Position } from './game';
import { previewMoves, riskyDestinations } from './hints';

function positionAfter(...sanMoves: readonly string[]): Position {
  const record: GameRecord = { ...newGame('w', 1), sanMoves };
  return positionOf(record);
}

const START_FEN: string = new Chess().fen();

describe('riskyDestinations', () => {
  it('should map only destinations an enemy piece could capture on when some are safe', () => {
    const position: Position = positionAfter('e4', 'd5');

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(
      position.fen,
      position.legalMoves,
      'f1',
    );

    expect(risky).toEqual(
      new Map<Square, readonly Square[]>([
        ['a6', ['b7', 'b8']],
        ['c4', ['d5']],
      ]),
    );
  });

  it('should list each promotion destination once when four promotions share it', () => {
    const position: Position = positionAfter(
      'h4',
      'g5',
      'hxg5',
      'h6',
      'gxh6',
      'Bg7',
      'hxg7',
      'Nf6',
    );

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(
      position.fen,
      position.legalMoves,
      'g7',
    );

    expect(risky.get('g8')).toEqual(['f6', 'h8']);
    expect(risky.has('h8')).toBe(false);
    expect([...risky.keys()]).toEqual(['g8']);
  });

  it('should return an empty map when the piece has no legal moves', () => {
    const position: Position = positionAfter();

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(
      position.fen,
      position.legalMoves,
      'a1',
    );

    expect(risky.size).toBe(0);
  });

  it('should not mutate the legal moves when computing risk', () => {
    const position: Position = positionAfter('e4', 'd5');
    const legalMoves: Position['legalMoves'] = Object.freeze(
      position.legalMoves.map((move) => Object.freeze({ ...move })),
    );

    const compute = (): ReadonlyMap<Square, readonly Square[]> =>
      riskyDestinations(position.fen, legalMoves, 'f1');

    expect(compute).not.toThrow();
    expect(legalMoves).toEqual(position.legalMoves);
  });
});

describe('previewMoves', () => {
  it('should show the moves of a piece as if its side were to move when it is not their turn', () => {
    const moves: readonly Square[] = previewMoves(START_FEN, 'g8');

    expect(moves).toEqual(['f6', 'h6']);
  });

  it('should return no moves when the square is empty', () => {
    const moves: readonly Square[] = previewMoves(START_FEN, 'e4');

    expect(moves).toEqual([]);
  });

  it('should return no moves when switching the turn would leave the other side in check', () => {
    const position: Position = positionAfter('e4', 'f5', 'Qh5+');

    const moves: readonly Square[] = previewMoves(position.fen, 'h5');

    expect(moves).toEqual([]);
  });

  it('should return sorted moves when the piece belongs to the side to move', () => {
    const moves: readonly Square[] = previewMoves(START_FEN, 'e2');

    expect(moves).toEqual(['e3', 'e4']);
  });

  it('should include en passant when the pawn belongs to the side to move', () => {
    const position: Position = positionAfter('e4', 'a6', 'e5', 'd5');

    const moves: readonly Square[] = previewMoves(position.fen, 'e5');

    expect(moves).toEqual(['d6', 'e6']);
  });
});

import { Chess } from 'chess.js';
import type { Move, Square } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { START_FEN, newGame, positionOf } from './game';
import type { GameRecord, MoveInput, Position } from './game';
import { previewMoves, riskyDestinations } from './hints';

function positionAfter(...sanMoves: readonly string[]): Position {
  const record: GameRecord = {
    ...newGame('w', 1),
    segments: [{ startFen: START_FEN, sanMoves }],
  };
  return positionOf(record);
}

type RiskMap = ReadonlyMap<Square, readonly Square[]>;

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
      position.legalMoves.map((move: MoveInput): MoveInput => Object.freeze({ ...move })),
    );

    const compute: () => RiskMap = (): RiskMap => riskyDestinations(position.fen, legalMoves, 'f1');

    expect(compute).not.toThrow();
    expect(legalMoves).toEqual(position.legalMoves);
  });
});

describe('riskyDestinations with special captures', () => {
  it('should leave a destination out when the only attacker is pinned', () => {
    const fen: string = '4k3/8/4n3/8/8/8/1B6/4R1K1 w - - 0 1';
    const legalMoves: readonly MoveInput[] = new Chess(fen)
      .moves({ verbose: true })
      .map((move: Move): MoveInput => ({ from: move.from, to: move.to }));

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(fen, legalMoves, 'b2');

    expect(risky).toEqual(new Map<Square, readonly Square[]>());
  });

  it('should list the pawn that could capture en passant when a pawn advances two squares', () => {
    const fen: string = '4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1';
    const legalMoves: readonly MoveInput[] = new Chess(fen)
      .moves({ verbose: true })
      .map((move: Move): MoveInput => ({ from: move.from, to: move.to }));

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(fen, legalMoves, 'e2');

    expect(risky.get('e4')).toEqual(['d4']);
  });
});

describe('riskyDestinations with king and mismatched input', () => {
  it('should not count the king as an attacker when the capture would be into check', () => {
    const fen: string = '4k3/8/1N6/8/8/8/8/3RK3 w - - 0 1';
    const legalMoves: readonly MoveInput[] = new Chess(fen)
      .moves({ verbose: true })
      .map((move: Move): MoveInput => ({ from: move.from, to: move.to }));

    const risky: ReadonlyMap<Square, readonly Square[]> = riskyDestinations(fen, legalMoves, 'd1');

    expect(risky.has('d7')).toBe(false);
    expect(risky.get('d8')).toEqual(['e8']);
  });

  it('should treat a move the position rejects as safe when legal moves come from another position', () => {
    const otherPosition: Position = positionAfter('e4', 'd5');

    const compute: () => RiskMap = (): RiskMap =>
      riskyDestinations(START_FEN, otherPosition.legalMoves, 'f1');

    expect(compute).not.toThrow();
    expect(compute().size).toBe(0);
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

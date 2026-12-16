import { allMoves } from '../core/game/game';
import type { GameRecord, Position } from '../core/game/game';
import type { SoundKind } from './sound';

export interface Snapshot {
  readonly record: GameRecord;
  readonly position: Position;
}

export function gameEnded(previous: Snapshot | null, current: Snapshot): boolean {
  return (
    previous !== null &&
    previous.position.outcome.kind === 'playing' &&
    current.position.outcome.kind !== 'playing'
  );
}

export function soundForChange(previous: Snapshot | null, current: Snapshot): SoundKind | null {
  if (previous === null) {
    return null;
  }
  if (gameEnded(previous, current)) {
    return 'game-over';
  }
  const moves: readonly string[] = allMoves(current.record);
  if (moves.length <= allMoves(previous.record).length) {
    return null;
  }
  if (moves[moves.length - 1].includes('x')) {
    return 'capture';
  }
  return current.position.inCheck ? 'check' : 'move';
}

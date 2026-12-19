import type { SearchLimit } from '../engine/uci-client';

export type WeakMoveKind = 'none' | 'random' | 'lower-candidate';

export interface Level {
  readonly id: number;
  readonly name: string;
  readonly description: string;
  readonly weakMoveChance: number;
  readonly weakMoveKind: WeakMoveKind;
  readonly skillLevel: number;
  readonly limit: SearchLimit;
}

export const LEVELS: readonly Level[] = [
  {
    id: 1,
    name: 'Newcomer',
    description: 'Moves almost at random. A good first opponent.',
    weakMoveChance: 0.8,
    weakMoveKind: 'random',
    skillLevel: 0,
    limit: { depth: 1 },
  },
  {
    id: 2,
    name: 'Beginner',
    description: 'Plays a real move about half the time.',
    weakMoveChance: 0.5,
    weakMoveKind: 'random',
    skillLevel: 0,
    limit: { depth: 1 },
  },
  {
    id: 3,
    name: 'Casual',
    description: 'Sees simple threats, still makes frequent mistakes.',
    weakMoveChance: 0.25,
    weakMoveKind: 'lower-candidate',
    skillLevel: 0,
    limit: { depth: 2 },
  },
  {
    id: 4,
    name: 'Improver',
    description: 'Mostly sensible, with the occasional slip.',
    weakMoveChance: 0.1,
    weakMoveKind: 'lower-candidate',
    skillLevel: 3,
    limit: { depth: 4 },
  },
  {
    id: 5,
    name: 'Club',
    description: 'Steady play that punishes loose pieces.',
    weakMoveChance: 0,
    weakMoveKind: 'none',
    skillLevel: 7,
    limit: { depth: 6 },
  },
  {
    id: 6,
    name: 'Strong',
    description: 'Plans a few moves ahead and rarely blunders.',
    weakMoveChance: 0,
    weakMoveKind: 'none',
    skillLevel: 12,
    limit: { depth: 10 },
  },
  {
    id: 7,
    name: 'Expert',
    description: 'Stronger than most club players.',
    weakMoveChance: 0,
    weakMoveKind: 'none',
    skillLevel: 17,
    limit: { moveTimeMs: 500 },
  },
  {
    id: 8,
    name: 'Maximum',
    description: 'The engine at full strength.',
    weakMoveChance: 0,
    weakMoveKind: 'none',
    skillLevel: 20,
    limit: { moveTimeMs: 1000 },
  },
];

export function levelById(id: number): Level {
  const level: Level | undefined = LEVELS.find((candidate: Level): boolean => candidate.id === id);
  if (level === undefined) {
    throw new RangeError(`Unknown difficulty level: ${id}`);
  }
  return level;
}

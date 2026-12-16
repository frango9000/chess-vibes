export type Pair = 'novice' | number;

export interface TuneOptions {
  readonly pair: Pair;
  readonly games: number;
  readonly seed: number;
}

export const DEFAULT_GAMES: number = 100;
export const DEFAULT_SEED: number = 1;
const HIGHEST_LEVEL: number = 8;

function readInteger(name: string, raw: string | undefined, minimum: number): number {
  const value: number = Number(raw);
  if (raw === undefined || !Number.isInteger(value) || value < minimum) {
    throw new Error(`${name} needs an integer of at least ${minimum}, got ${String(raw)}`);
  }
  return value;
}

function readPair(raw: string | undefined): Pair {
  if (raw === 'novice') {
    return 'novice';
  }
  const level: number = Number(raw);
  if (!Number.isInteger(level) || level < 2 || level > HIGHEST_LEVEL) {
    throw new Error(
      `--pair needs novice or a level from 2 to ${HIGHEST_LEVEL}, got ${String(raw)}`,
    );
  }
  return level;
}

export function parseArgs(argv: readonly string[]): TuneOptions {
  const values: Map<string, string> = new Map();
  for (let index: number = 0; index < argv.length; index += 2) {
    const flag: string = argv[index];
    if (!['--pair', '--games', '--seed'].includes(flag)) {
      throw new Error(`unknown option ${flag}`);
    }
    values.set(flag, argv[index + 1]);
  }
  return {
    pair: readPair(values.get('--pair')),
    games: values.has('--games') ? readInteger('--games', values.get('--games'), 1) : DEFAULT_GAMES,
    seed: values.has('--seed') ? readInteger('--seed', values.get('--seed'), 0) : DEFAULT_SEED,
  };
}

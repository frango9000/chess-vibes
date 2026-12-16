import { UciClient } from '../../src/app/core/engine/uci-client';
import { levelById } from '../../src/app/core/difficulty/levels';
import { levelMover, noviceMover, playSeries, seededRandom } from '../../src/app/core/tuning/match';
import type { Mover, SeriesScore } from '../../src/app/core/tuning/match';
import { parseArgs } from './args';
import type { Pair, TuneOptions } from './args';
import { createNodeTransport } from './node-transport';

const PROGRESS_EVERY: number = 10;
const LEVEL_RULE_PERCENT: number = 60;
const NOVICE_RULE_PERCENT: number = 80;

interface Series {
  readonly label: string;
  readonly first: Mover;
  readonly second: Mover;
  readonly requiredPercent: number;
  readonly countsDraws: boolean;
}

function percentOf(games: number, percent: number): number {
  return (games * percent) / 100;
}

function scoreOf(score: SeriesScore, countsDraws: boolean): number {
  return score.wins + (countsDraws ? score.draws / 2 : 0);
}

async function startEngine(): Promise<UciClient> {
  const client: UciClient = new UciClient(createNodeTransport());
  await client.init();
  return client;
}

async function buildSeries(pair: Pair, engines: UciClient[]): Promise<Series> {
  const lower: UciClient = await startEngine();
  engines.push(lower);
  if (pair === 'novice') {
    return {
      label: 'novice vs level 1',
      first: noviceMover,
      second: levelMover(levelById(1), lower),
      requiredPercent: NOVICE_RULE_PERCENT,
      countsDraws: false,
    };
  }
  const upper: UciClient = await startEngine();
  engines.push(upper);
  return {
    label: `level ${pair} vs level ${pair - 1}`,
    first: levelMover(levelById(pair), upper),
    second: levelMover(levelById(pair - 1), lower),
    requiredPercent: LEVEL_RULE_PERCENT,
    countsDraws: true,
  };
}

function progressLogger(
  label: string,
  games: number,
  countsDraws: boolean,
): (played: number, score: SeriesScore) => void {
  return (played: number, score: SeriesScore): void => {
    if (played % PROGRESS_EVERY === 0) {
      const line: string = `${label}: ${played}/${games} games, score ${scoreOf(score, countsDraws)}`;
      process.stderr.write(`${line}\n`);
    }
  };
}

async function run(options: TuneOptions): Promise<boolean> {
  const engines: UciClient[] = [];
  try {
    const series: Series = await buildSeries(options.pair, engines);
    const score: SeriesScore = await playSeries(
      series.first,
      series.second,
      options.games,
      seededRandom(options.seed),
      progressLogger(series.label, options.games, series.countsDraws),
    );
    const points: number = scoreOf(score, series.countsDraws);
    const threshold: number = percentOf(options.games, series.requiredPercent);
    const passed: boolean = points >= threshold;
    process.stdout.write(
      `${series.label}: games ${options.games}, W/D/L ${score.wins}/${score.draws}/${score.losses}, ` +
        `score ${points}/${options.games}, needs ${threshold}, ${passed ? 'PASS' : 'FAIL'}\n`,
    );
    return passed;
  } finally {
    engines.forEach((engine: UciClient): void => engine.dispose());
  }
}

async function main(): Promise<void> {
  const options: TuneOptions = parseArgs(process.argv.slice(2));
  const passed: boolean = await run(options);
  process.exitCode = passed ? 0 : 1;
}

main().catch((error: unknown): void => {
  const message: string = error instanceof Error ? error.message : String(error);
  process.stderr.write(`tune failed: ${message}\n`);
  process.exitCode = 2;
});

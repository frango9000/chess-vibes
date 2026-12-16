import type { Page } from '@playwright/test';
import {
  REPLY_TIMEOUT_MS,
  expect,
  moveCells,
  movePiece,
  startGame,
  test,
  waitForOfflineReady,
} from './helpers';

const ENGINE_URL: string = 'engine/stockfish-19-lite-single.js';
const ENGINE_LEVEL: number = 5;
const BEST_MOVE_PATTERN: RegExp = /^bestmove [a-h][1-8][a-h][1-8]/;

async function bestMoveFromWorker(page: Page): Promise<string> {
  return page.evaluate(
    (engineUrl: string): Promise<string> =>
      new Promise<string>((resolve, reject) => {
        const worker: Worker = new Worker(engineUrl);
        worker.onerror = (event: ErrorEvent): void => reject(new Error(event.message));
        worker.onmessage = (event: MessageEvent<unknown>): void => {
          const line: string = String(event.data);
          if (line.startsWith('bestmove')) {
            worker.terminate();
            resolve(line);
          }
        };
        worker.postMessage('uci');
        worker.postMessage('position startpos');
        worker.postMessage('go depth 1');
      }),
    ENGINE_URL,
  );
}

test('should return a best move from the engine worker when online', async ({ page }) => {
  await page.goto('./');

  const bestMove: string = await bestMoveFromWorker(page);

  expect(bestMove).toMatch(BEST_MOVE_PATTERN);
});

test('should return a best move from the engine worker when offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'service worker offline check runs in Chromium only');
  test.setTimeout(60_000);
  await waitForOfflineReady(page);

  await context.setOffline(true);
  await page.reload();
  const bestMove: string = await bestMoveFromWorker(page);

  expect(bestMove).toMatch(BEST_MOVE_PATTERN);
});

test('should play the engine reply through the app when offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'service worker offline check runs in Chromium only');
  test.setTimeout(90_000);
  await waitForOfflineReady(page);
  await context.setOffline(true);
  await startGame(page, 'w', ENGINE_LEVEL);

  await movePiece(page, 'e2', 'e4', 'w');

  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
  await expect(page.getByTestId('engine-error')).toBeHidden();
});

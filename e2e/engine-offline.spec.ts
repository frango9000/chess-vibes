import { expect, test, type Page } from '@playwright/test';

const ENGINE_URL = 'engine/stockfish-19-lite-single.js';
const BEST_MOVE_PATTERN = /^bestmove [a-h][1-8][a-h][1-8]/;

async function bestMoveFromWorker(page: Page): Promise<string> {
  return page.evaluate(
    (engineUrl: string): Promise<string> =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker(engineUrl);
        worker.onerror = (event: ErrorEvent): void => reject(new Error(event.message));
        worker.onmessage = (event: MessageEvent<unknown>): void => {
          const line = String(event.data);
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

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error: Error) => errors.push(error.message));
  return errors;
}

function policyErrors(errors: string[]): string[] {
  return errors.filter((error: string) => error.includes('Content Security Policy'));
}

test('should return a best move from the engine worker when online', async ({ page }) => {
  const errors: string[] = collectConsoleErrors(page);
  await page.goto('./');

  const bestMove: string = await bestMoveFromWorker(page);

  expect(bestMove).toMatch(BEST_MOVE_PATTERN);
  expect(policyErrors(errors)).toEqual([]);
});

test('should return a best move from the engine worker when offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'service worker offline check runs in Chromium only');
  test.setTimeout(60_000);
  const errors: string[] = collectConsoleErrors(page);
  await page.goto('./');
  await page.evaluate(async (): Promise<void> => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(
    async (): Promise<boolean> =>
      navigator.serviceWorker.controller !== null &&
      (await caches.match('engine/stockfish-19-lite-single.wasm')) !== undefined,
    undefined,
    { timeout: 45_000 },
  );

  await context.setOffline(true);
  await page.reload();
  const bestMove: string = await bestMoveFromWorker(page);

  expect(bestMove).toMatch(BEST_MOVE_PATTERN);
  expect(policyErrors(errors)).toEqual([]);
});

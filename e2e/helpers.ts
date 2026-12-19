import {
  expect,
  test as base,
  type ConsoleMessage,
  type Locator,
  type Page,
} from '@playwright/test';

export type Side = 'w' | 'b';

export interface SeedRecord {
  readonly playerColor: Side;
  readonly levelId: number;
  readonly sanMoves: readonly string[];
  readonly resigned: boolean;
}

const GAME_KEY: string = 'chess-vibes.game';
const FILES: string = 'abcdefgh';
const BOARD_SIZE: number = 8;
const SQUARE_PATTERN: RegExp = /^[a-h][1-8]$/;
const LEVEL_COUNT: number = 8;
const ORIENTATION_CLASS: Readonly<Record<Side, RegExp>> = {
  w: /\borientation-white\b/,
  b: /\borientation-black\b/,
};

export const REPLY_TIMEOUT_MS: number = 10_000;

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message: ConsoleMessage): void => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error: Error) => errors.push(error.message));
  return errors;
}

function policyErrors(errors: readonly string[]): string[] {
  return errors.filter((error: string) => error.includes('Content Security Policy'));
}

export const test = base.extend<{ policyGuard: void }>({
  policyGuard: [
    async ({ page }, use): Promise<void> => {
      const errors: string[] = collectConsoleErrors(page);
      await use();
      expect(policyErrors(errors)).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export function moveCells(page: Page): Locator {
  return page.getByTestId('move-list').locator('.move');
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export async function squareCenter(page: Page, square: string, orientation: Side): Promise<Point> {
  if (!SQUARE_PATTERN.test(square)) {
    throw new Error(`Not a square: ${square}`);
  }
  const box: { x: number; y: number; width: number; height: number } | null = await page
    .getByTestId('board')
    .locator('cg-board')
    .boundingBox();
  if (box === null) {
    throw new Error('The board is not visible');
  }
  const file: number = FILES.indexOf(square[0]);
  const rank: number = Number(square[1]) - 1;
  const column: number = orientation === 'w' ? file : BOARD_SIZE - 1 - file;
  const row: number = orientation === 'w' ? BOARD_SIZE - 1 - rank : rank;
  const size: number = box.width / BOARD_SIZE;
  return { x: box.x + (column + 0.5) * size, y: box.y + (row + 0.5) * size };
}

export async function clickSquare(page: Page, square: string, orientation: Side): Promise<void> {
  const point: Point = await squareCenter(page, square, orientation);
  await page.mouse.click(point.x, point.y);
}

export async function tapSquare(page: Page, square: string, orientation: Side): Promise<void> {
  const point: Point = await squareCenter(page, square, orientation);
  await page.touchscreen.tap(point.x, point.y);
}

export async function rightClickSquare(
  page: Page,
  square: string,
  orientation: Side,
): Promise<void> {
  const point: Point = await squareCenter(page, square, orientation);
  await page.mouse.click(point.x, point.y, { button: 'right' });
}

export async function hoverSquare(page: Page, square: string, orientation: Side): Promise<void> {
  const point: Point = await squareCenter(page, square, orientation);
  await page.mouse.move(point.x, point.y);
}

export async function movePiece(
  page: Page,
  from: string,
  to: string,
  orientation: Side,
): Promise<void> {
  await clickSquare(page, from, orientation);
  await clickSquare(page, to, orientation);
}

export async function startGame(page: Page, color: Side, levelId: number): Promise<void> {
  await page.goto('./');
  await expect(page.getByTestId('new-game-dialog')).toBeVisible();
  await page.getByTestId(`color-${color}`).check();
  await page.getByTestId('level-slider').fill(String(levelId));
  await page.getByTestId('start').click();
  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
  await expect(page.getByTestId('opponent-strip')).toContainText(
    `Level ${levelId} of ${LEVEL_COUNT}`,
  );
  await expect(page.getByTestId('board').locator('.cg-wrap')).toHaveClass(ORIENTATION_CLASS[color]);
}

export async function enableDebugMode(page: Page): Promise<void> {
  await page.getByTestId('settings').click();
  await page.getByTestId('debug-toggle').check();
  await page.getByTestId('settings-close').click();
  await expect(page.getByTestId('settings-dialog')).toBeHidden();
  await expect(page.getByTestId('debug-tag')).toBeVisible();
}

export async function editSquare(
  page: Page,
  square: string,
  testId: string,
  orientation: Side,
): Promise<void> {
  await rightClickSquare(page, square, orientation);
  await page.getByTestId(testId).click();
  await expect(page.getByTestId('edit-menu')).toBeHidden();
}

export async function piecesAt(page: Page, square: string, orientation: Side): Promise<number> {
  const point: Point = await squareCenter(page, square, orientation);
  return page.evaluate(
    ({ x, y }: Point): number =>
      Array.from(document.querySelectorAll('cg-board piece')).filter((piece: Element): boolean => {
        const box: DOMRect = piece.getBoundingClientRect();
        return box.left <= x && x <= box.right && box.top <= y && y <= box.bottom;
      }).length,
    point,
  );
}

// chessground pools its squares: an unused one stays in the DOM with display none
export function boardMarks(page: Page, selector: string): Locator {
  return page.getByTestId('board').locator(`cg-board square${selector}:visible`);
}

export async function seedGame(page: Page, record: SeedRecord): Promise<void> {
  await page.goto('./');
  await page.evaluate(([key, value]: [string, string]): void => localStorage.setItem(key, value), [
    GAME_KEY,
    JSON.stringify({ version: 1, data: record }),
  ] as [string, string]);
  await page.reload();
  await expect(page.getByTestId('board').locator('cg-board')).toBeVisible();
  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
  await expect(moveCells(page)).toHaveCount(record.sanMoves.length);
}

export async function waitForOfflineReady(page: Page): Promise<void> {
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
}

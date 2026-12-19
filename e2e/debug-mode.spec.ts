import type { CDPSession } from '@playwright/test';
import {
  REPLY_TIMEOUT_MS,
  boardMarks,
  editSquare,
  enableDebugMode,
  expect,
  moveCells,
  movePiece,
  clickSquare,
  piecesAt,
  rightClickSquare,
  squareCenter,
  startGame,
  test,
  type Point,
} from './helpers';

const LONG_PRESS_HOLD_MS: number = 600;
const CHROMIUM_ONLY: string = 'synthetic touch points can only be built in Chromium';

test('should not open the edit menu when debug mode is off', async ({ page }) => {
  await startGame(page, 'w', 1);

  await rightClickSquare(page, 'e2', 'w');

  await expect(page.getByTestId('edit-menu')).toBeHidden();
  await expect(page.getByTestId('debug-tag')).toBeHidden();
});

test('should empty a square and play on against the computer when debug mode is on', async ({
  page,
}) => {
  await startGame(page, 'w', 1);
  await enableDebugMode(page);
  expect(await piecesAt(page, 'd8', 'w')).toBe(1);

  await editSquare(page, 'd8', 'edit-empty', 'w');

  await expect.poll((): Promise<number> => piecesAt(page, 'd8', 'w')).toBe(0);
  await expect(page.getByTestId('move-edit')).toBeVisible();
  await movePiece(page, 'e2', 'e4', 'w');
  await expect(moveCells(page).first()).toHaveText('e4');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
});

test('should pause the board until the king is back when a king is removed', async ({ page }) => {
  await startGame(page, 'w', 1);
  await enableDebugMode(page);

  await editSquare(page, 'e1', 'edit-empty', 'w');

  await expect(page.getByTestId('paused-banner')).toContainText('White has no king');
  await clickSquare(page, 'e2', 'w');
  await expect(boardMarks(page, '.move-dest')).toHaveCount(0);

  await editSquare(page, 'e1', 'edit-w-k', 'w');

  await expect(page.getByTestId('paused-banner')).toBeHidden();
  await clickSquare(page, 'e2', 'w');
  await expect(boardMarks(page, '.move-dest')).toHaveCount(2);
});

test('should pause the board when a queen added to the start position makes 33 pieces', async ({
  page,
}) => {
  await startGame(page, 'w', 1);
  await enableDebugMode(page);

  await editSquare(page, 'e4', 'edit-w-q', 'w');

  await expect(page.getByTestId('paused-banner')).toContainText(
    'There are more than 32 pieces on the board',
  );
  await clickSquare(page, 'd2', 'w');
  await expect(boardMarks(page, '.move-dest')).toHaveCount(0);
});

test('should pause the board until a pawn is gone when a knight is added beside all 8 pawns', async ({
  page,
}) => {
  await startGame(page, 'w', 1);
  await enableDebugMode(page);

  await editSquare(page, 'a3', 'edit-w-n', 'w');

  await expect(page.getByTestId('paused-banner')).toContainText(
    'White has more pieces than its missing pawns could have become',
  );
  await expect(moveCells(page)).toHaveCount(0);

  await editSquare(page, 'a2', 'edit-empty', 'w');

  await expect(page.getByTestId('paused-banner')).toBeHidden();
  await movePiece(page, 'e2', 'e4', 'w');
  await expect(moveCells(page).first()).toHaveText('e4');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
});

test('should keep an edited board after a reload', async ({ page }) => {
  await startGame(page, 'w', 1);
  await enableDebugMode(page);
  await editSquare(page, 'd8', 'edit-empty', 'w');
  await expect.poll((): Promise<number> => piecesAt(page, 'd8', 'w')).toBe(0);

  await page.reload();

  await expect(page.getByTestId('board').locator('cg-board')).toBeVisible();
  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
  await expect(page.getByTestId('move-edit')).toBeVisible();
  await expect.poll((): Promise<number> => piecesAt(page, 'e8', 'w')).toBe(1);
  await expect.poll((): Promise<number> => piecesAt(page, 'd8', 'w')).toBe(0);
});

test.describe('long press', () => {
  test.use({ hasTouch: true });

  test('should open the edit menu when a square is long-pressed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', CHROMIUM_ONLY);
    await startGame(page, 'w', 1);
    await enableDebugMode(page);
    const point: Point = await squareCenter(page, 'e2', 'w');
    const session: CDPSession = await page.context().newCDPSession(page);
    const touchPoints: { x: number; y: number }[] = [{ x: point.x, y: point.y }];

    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    await page.waitForTimeout(LONG_PRESS_HOLD_MS);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    await expect(page.getByTestId('edit-menu')).toBeVisible();
    await expect(boardMarks(page, '.selected')).toHaveCount(0);
  });
});

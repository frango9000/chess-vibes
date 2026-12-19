import {
  REPLY_TIMEOUT_MS,
  expect,
  moveCells,
  movePiece,
  seedGame,
  startGame,
  test,
} from './helpers';

const ENGINE_LEVEL: number = 5;
const PROMOTION_MOVES: readonly string[] = ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6'];

test("should show the computer's reply when the player moves on level 1", async ({ page }) => {
  await startGame(page, 'w', 1);

  await movePiece(page, 'e2', 'e4', 'w');

  await expect(moveCells(page).first()).toHaveText('e4');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
});

test('should get every reply from the engine when the player moves on level 5', async ({
  page,
}) => {
  await startGame(page, 'w', ENGINE_LEVEL);

  await movePiece(page, 'e2', 'e4', 'w');

  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
  await expect(page.getByTestId('engine-error')).toBeHidden();
});

test('should remove only the last two moves when take back is used', async ({ page }) => {
  await startGame(page, 'w', 1);
  await movePiece(page, 'e2', 'e4', 'w');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
  await movePiece(page, 'g1', 'f3', 'w');
  await expect(moveCells(page)).toHaveCount(4, { timeout: REPLY_TIMEOUT_MS });
  await expect(page.getByTestId('take-back')).toBeEnabled();

  await page.getByTestId('take-back').click();

  await expect(moveCells(page)).toHaveCount(2);
  await expect(moveCells(page).first()).toHaveText('e4');
  await expect(page.getByTestId('take-back')).toBeEnabled();
});

test('should restore the game when the page is reloaded', async ({ page }) => {
  await startGame(page, 'w', 1);
  await movePiece(page, 'e2', 'e4', 'w');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });
  const movesBefore: string[] = await moveCells(page).allTextContents();

  await page.reload();

  await expect(moveCells(page)).toHaveCount(2);
  expect(await moveCells(page).allTextContents()).toEqual(movesBefore);
  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
});

test('should let the computer move first when the player is black', async ({ page }) => {
  await startGame(page, 'b', 1);
  await expect(moveCells(page)).toHaveCount(1, { timeout: REPLY_TIMEOUT_MS });
  await expect(page.getByTestId('player-strip')).toContainText('your move');

  await movePiece(page, 'g8', 'f6', 'b');

  await expect(moveCells(page).nth(1)).toHaveText('Nf6');
  await expect(moveCells(page)).toHaveCount(3, { timeout: REPLY_TIMEOUT_MS });
});

test('should show the result when the player resigns', async ({ page }) => {
  await startGame(page, 'w', 1);

  await page.getByTestId('resign').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-yes').click();

  await expect(page.getByTestId('game-over-dialog')).toBeVisible();
  await expect(page.getByTestId('game-over-message')).toHaveText('You resigned.');
  await expect(page.getByTestId('confirm-dialog')).toBeHidden();
});

test('should promote through the picker', async ({ page }) => {
  await seedGame(page, {
    playerColor: 'w',
    levelId: 1,
    sanMoves: PROMOTION_MOVES,
    resigned: false,
  });

  await movePiece(page, 'g7', 'g8', 'w');
  await page.getByRole('button', { name: 'Queen' }).click();

  await expect(moveCells(page).nth(PROMOTION_MOVES.length)).toHaveText(/^g8=Q/);
});

test('should put the pawn back when the promotion picker is cancelled', async ({ page }) => {
  await seedGame(page, {
    playerColor: 'w',
    levelId: 1,
    sanMoves: PROMOTION_MOVES,
    resigned: false,
  });
  await movePiece(page, 'g7', 'g8', 'w');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Queen' })).toBeHidden();
  await expect(moveCells(page)).toHaveCount(PROMOTION_MOVES.length);

  await movePiece(page, 'g7', 'g8', 'w');

  await expect(page.getByRole('button', { name: 'Queen' })).toBeVisible();
});

test('should castle on the board', async ({ page }) => {
  const moves: readonly string[] = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
  await seedGame(page, { playerColor: 'w', levelId: 1, sanMoves: moves, resigned: false });

  await movePiece(page, 'e1', 'g1', 'w');

  await expect(moveCells(page).nth(moves.length)).toHaveText('O-O');
});

test('should capture en passant on the board', async ({ page }) => {
  const moves: readonly string[] = ['e4', 'a6', 'e5', 'd5'];
  await seedGame(page, { playerColor: 'w', levelId: 1, sanMoves: moves, resigned: false });

  await movePiece(page, 'e5', 'd6', 'w');

  await expect(moveCells(page).nth(moves.length)).toHaveText('exd6');
});

test('should start a game with the keyboard alone', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('new-game-dialog')).toBeVisible();

  await expect(page.getByTestId('color-w')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('level-slider')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('start')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
  await expect(page.getByTestId('board').locator('cg-board')).toBeVisible();
});

test('should open the new game dialog when a running game is replaced', async ({ page }) => {
  await startGame(page, 'w', 1);
  await movePiece(page, 'e2', 'e4', 'w');
  await expect(moveCells(page)).toHaveCount(2, { timeout: REPLY_TIMEOUT_MS });

  await page.getByTestId('new-game').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  await page.getByTestId('confirm-yes').click();
  await expect(page.getByTestId('new-game-dialog')).toBeVisible();
  await expect(page.getByTestId('confirm-dialog')).toBeHidden();
  await page.getByTestId('start').click();

  await expect(page.getByTestId('new-game-dialog')).toBeHidden();
  await expect(moveCells(page)).toHaveCount(0);
});

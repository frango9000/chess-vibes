import type { Locator, Page } from '@playwright/test';
import { clickSquare, expect, hoverSquare, seedGame, startGame, test } from './helpers';

const CAPTURE_MOVES: readonly string[] = ['e4', 'd5'];
const MARK_PROPERTIES: readonly string[] = ['background-image', 'box-shadow'];
const FILES: string = 'abcdefgh';
const BOARD_SIZE: number = 8;
const CHROMIUM_ONLY: string = 'hover needs a mouse pointer, checked in Chromium only';

// chessground pools its squares: an unused one stays in the DOM with display none
function marks(page: Page, selector: string): Locator {
  return page.getByTestId('board').locator(`cg-board square${selector}:visible`);
}

async function seedCapture(page: Page): Promise<void> {
  await seedGame(page, { playerColor: 'w', levelId: 1, sanMoves: CAPTURE_MOVES, resigned: false });
}

async function squaresOf(page: Page, selector: string): Promise<string[]> {
  const names: string[] = await page.getByTestId('board').evaluate(
    (host: Element, args: { selector: string; files: string; size: number }): string[] => {
      const board: Element | null = host.querySelector('cg-board');
      if (board === null) {
        return [];
      }
      const area: DOMRect = board.getBoundingClientRect();
      const cell: number = area.width / args.size;
      const shown: Element[] = Array.from(board.querySelectorAll(`square${args.selector}`)).filter(
        (element: Element): boolean => getComputedStyle(element).display !== 'none',
      );
      return shown.map((element: Element): string => {
        const rect: DOMRect = element.getBoundingClientRect();
        const column: number = Math.floor((rect.x + rect.width / 2 - area.x) / cell);
        const row: number = Math.floor((rect.y + rect.height / 2 - area.y) / cell);
        return `${args.files[column]}${args.size - row}`;
      });
    },
    { selector, files: FILES, size: BOARD_SIZE },
  );
  return names.sort();
}

async function paintOf(square: Locator): Promise<string[]> {
  return square.evaluate((element: Element, properties: readonly string[]): string[] => {
    const style: CSSStyleDeclaration = getComputedStyle(element);
    return properties.map((property: string): string => style.getPropertyValue(property));
  }, MARK_PROPERTIES);
}

test('should mark legal destinations when the player holds a piece', async ({ page }) => {
  await startGame(page, 'w', 1);

  await clickSquare(page, 'e2', 'w');

  const destinations: Locator = marks(page, '.move-dest');
  await expect(destinations).toHaveCount(2);
  expect(await squaresOf(page, '.move-dest')).toEqual(['e3', 'e4']);
  for (const paint of await Promise.all(
    (await destinations.all()).map((square: Locator): Promise<string[]> => paintOf(square)),
  )) {
    expect(paint.some((value: string): boolean => value !== 'none')).toBe(true);
  }
});

test('should mark risky destinations in red when a capture awaits there', async ({ page }) => {
  await seedCapture(page);

  await clickSquare(page, 'f1', 'w');

  await expect(marks(page, '.risky')).toHaveCount(2);
  expect(await squaresOf(page, '.risky')).toEqual(['a6', 'c4']);
});

test('should outline the attackers when pointing at a risky square', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', CHROMIUM_ONLY);
  await seedCapture(page);
  await clickSquare(page, 'f1', 'w');
  await expect(marks(page, '.risky')).toHaveCount(2);

  await hoverSquare(page, 'c4', 'w');

  await expect(marks(page, '.attacker')).toHaveCount(1);
  expect(await squaresOf(page, '.attacker')).toEqual(['d5']);
});

test("should preview a piece's moves on hover", async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', CHROMIUM_ONLY);
  await startGame(page, 'w', 1);

  await hoverSquare(page, 'g8', 'w');

  await expect(marks(page, '.preview')).toHaveCount(2);

  await page.mouse.move(0, 0);

  await expect(marks(page, '.preview')).toHaveCount(0);
});

test('should ring a capture in a hover preview', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', CHROMIUM_ONLY);
  await seedCapture(page);

  await hoverSquare(page, 'e4', 'w');

  const rings: Locator = marks(page, '.preview.oc');
  await expect(rings).toHaveCount(1);
  expect(await squaresOf(page, '.preview.oc')).toEqual(['d5']);
  const [image]: string[] = await paintOf(rings);
  expect(image).not.toBe('none');
});

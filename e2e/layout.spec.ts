import type { Locator, Page } from '@playwright/test';
import { expect, seedGame, test } from './helpers';

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const SIZES: readonly Size[] = [
  { width: 320, height: 568 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
  { width: 740, height: 360 },
  { width: 671, height: 1042 },
];

const BUTTON_IDS: readonly string[] = ['take-back', 'resign', 'new-game'];
const SUBPIXEL: number = 1;

test.describe('layout', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'layout is checked in Chromium only');

  async function boxOf(locator: Locator): Promise<Box> {
    const box: Box | null = await locator.boundingBox();
    if (box === null) {
      throw new Error('Element is not visible');
    }
    return box;
  }

  function expectInside(box: Box, size: Size): void {
    expect(box.x).toBeGreaterThanOrEqual(-SUBPIXEL);
    expect(box.y).toBeGreaterThanOrEqual(-SUBPIXEL);
    expect(box.x + box.width).toBeLessThanOrEqual(size.width + SUBPIXEL);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + SUBPIXEL);
  }

  async function openSeededGame(page: Page, size: Size): Promise<void> {
    await page.setViewportSize(size);
    await seedGame(page, {
      playerColor: 'w',
      levelId: 1,
      sanMoves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
      resigned: false,
    });
  }

  for (const size of SIZES) {
    const label: string = `${size.width}x${size.height}`;

    test(`should not scroll horizontally when the screen is ${label}`, async ({ page }) => {
      await openSeededGame(page, size);

      const overflow: boolean = await page.evaluate(
        (): boolean => document.documentElement.scrollWidth > window.innerWidth,
      );

      expect(overflow).toBe(false);
    });

    test(`should keep the board and buttons inside the screen when it is ${label}`, async ({
      page,
    }) => {
      await openSeededGame(page, size);

      expectInside(await boxOf(page.getByTestId('board').locator('cg-board')), size);
      for (const id of BUTTON_IDS) {
        expectInside(await boxOf(page.getByTestId(id)), size);
      }
    });

    test(`should fill the board area with the squares when the screen is ${label}`, async ({
      page,
    }) => {
      await openSeededGame(page, size);

      const area: Box = await boxOf(page.getByTestId('board'));
      const squares: Box = await boxOf(page.getByTestId('board').locator('cg-board'));

      expect(Math.abs(squares.x - area.x)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs(squares.y - area.y)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs(squares.width - area.width)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs(squares.height - area.height)).toBeLessThanOrEqual(SUBPIXEL);
    });

    test(`should draw the board outline flush with the squares when the screen is ${label}`, async ({
      page,
    }) => {
      await openSeededGame(page, size);

      const outlined: Box | null = await page.evaluate((): Box | null => {
        const candidates: readonly Element[] = [
          ...document.querySelectorAll('app-board, app-board *'),
        ];
        const found: Element | undefined = candidates.find(
          (element: Element): boolean => getComputedStyle(element).outlineStyle !== 'none',
        );
        if (found === undefined) {
          return null;
        }
        const rect: DOMRect = found.getBoundingClientRect();
        return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      });
      const squares: Box = await boxOf(page.getByTestId('board').locator('cg-board'));

      expect(outlined).not.toBeNull();
      expect(Math.abs((outlined as Box).x - squares.x)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs((outlined as Box).y - squares.y)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs((outlined as Box).width - squares.width)).toBeLessThanOrEqual(SUBPIXEL);
      expect(Math.abs((outlined as Box).height - squares.height)).toBeLessThanOrEqual(SUBPIXEL);
    });
  }

  test('should put the move list to the right of the board when the screen is 1280x800', async ({
    page,
  }) => {
    await openSeededGame(page, { width: 1280, height: 800 });

    const board: Box = await boxOf(page.getByTestId('board'));
    const moves: Box = await boxOf(page.getByTestId('move-list'));

    expect(moves.x).toBeGreaterThanOrEqual(board.x + board.width - SUBPIXEL);
  });

  test('should put the move list below the board when the screen is 375x812', async ({ page }) => {
    await openSeededGame(page, { width: 375, height: 812 });

    const board: Box = await boxOf(page.getByTestId('board'));
    const moves: Box = await boxOf(page.getByTestId('move-list'));

    expect(moves.y).toBeGreaterThanOrEqual(board.y + board.height - SUBPIXEL);
  });
});

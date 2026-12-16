import type { Locator, Page } from '@playwright/test';
import {
  clickSquare,
  expect,
  hoverSquare,
  seedGame,
  startGame,
  tapSquare,
  test,
  type Side,
} from './helpers';

const CAPTURE_MOVES: readonly string[] = ['e4', 'd5'];
const MARK_PROPERTIES: readonly string[] = ['background-image', 'box-shadow'];
const FILES: string = 'abcdefgh';
const BOARD_SIZE: number = 8;
const CHECK_MOVES: readonly string[] = ['e4', 'f5', 'Qh5+'];
const UNPAINTED: readonly string[] = ['transparent', 'rgba(0, 0, 0, 0)'];
const CHROMIUM_ONLY: string = 'hover needs a mouse pointer, checked in Chromium only';

// chessground pools its squares: an unused one stays in the DOM with display none
function marks(page: Page, selector: string): Locator {
  return page.getByTestId('board').locator(`cg-board square${selector}:visible`);
}

async function seedCapture(page: Page): Promise<void> {
  await seedGame(page, { playerColor: 'w', levelId: 1, sanMoves: CAPTURE_MOVES, resigned: false });
}

async function squaresOf(page: Page, selector: string, orientation: Side = 'w'): Promise<string[]> {
  const names: string[] = await page.getByTestId('board').evaluate(
    (
      host: Element,
      args: { selector: string; files: string; size: number; flipped: boolean },
    ): string[] => {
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
        const file: number = args.flipped ? args.size - 1 - column : column;
        const rank: number = args.flipped ? row + 1 : args.size - row;
        return `${args.files[file]}${rank}`;
      });
    },
    { selector, files: FILES, size: BOARD_SIZE, flipped: orientation === 'b' },
  );
  return names.sort();
}

async function paintOf(square: Locator): Promise<string[]> {
  return square.evaluate((element: Element, properties: readonly string[]): string[] => {
    const style: CSSStyleDeclaration = getComputedStyle(element);
    return properties.map((property: string): string => style.getPropertyValue(property));
  }, MARK_PROPERTIES);
}

interface AccentPaint {
  readonly image: string;
  readonly accent: string;
}

async function accentPaintOf(square: Locator): Promise<AccentPaint> {
  return square.evaluate((element: Element): AccentPaint => {
    const probe: HTMLElement = document.createElement('span');
    probe.style.color = getComputedStyle(element).getPropertyValue('--accent');
    document.body.append(probe);
    const accent: string = getComputedStyle(probe).color;
    probe.remove();
    return { image: getComputedStyle(element).backgroundImage, accent };
  });
}

async function styleOf(square: Locator, property: string): Promise<string> {
  return square.evaluate(
    (element: Element, name: string): string => getComputedStyle(element).getPropertyValue(name),
    property,
  );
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
  const { image, accent }: AccentPaint = await accentPaintOf(marks(page, '.risky').first());
  expect(accent).toMatch(/^rgb/);
  expect(image).toContain(accent);
});

test(
  'should hold and release a piece with taps when the player uses a touch screen',
  { tag: '@touch' },
  async ({ page }) => {
    await seedCapture(page);

    await tapSquare(page, 'f1', 'w');

    await expect(marks(page, '.move-dest')).not.toHaveCount(0);
    await expect(marks(page, '.risky')).toHaveCount(2);
    expect(await squaresOf(page, '.risky')).toEqual(['a6', 'c4']);

    await tapSquare(page, 'f1', 'w');

    await expect(marks(page, '.move-dest')).toHaveCount(0);
    await expect(marks(page, '.risky')).toHaveCount(0);
  },
);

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
  const plain: Locator = marks(page, '.preview:not(.oc)');
  await expect(plain).toHaveCount(1);
  expect(await squaresOf(page, '.preview:not(.oc)')).toEqual(['e5']);
});

test('should paint the held piece square when the player selects it', async ({ page }) => {
  await startGame(page, 'w', 1);

  await clickSquare(page, 'e2', 'w');

  const held: Locator = marks(page, '.selected');
  await expect(held).toHaveCount(1);
  expect(await squaresOf(page, '.selected')).toEqual(['e2']);
  expect(UNPAINTED).not.toContain(await styleOf(held, 'background-color'));
});

test('should paint the last move squares when a move was played', async ({ page }) => {
  await seedCapture(page);

  const lastMove: Locator = marks(page, '.last-move');
  await expect(lastMove).toHaveCount(2);
  expect(await squaresOf(page, '.last-move')).toEqual(['d5', 'd7']);
  for (const color of await Promise.all(
    (await lastMove.all()).map((square: Locator): Promise<string> =>
      styleOf(square, 'background-color'),
    ),
  )) {
    expect(UNPAINTED).not.toContain(color);
  }
});

test('should paint the king square when the player is in check', async ({ page }) => {
  await seedGame(page, { playerColor: 'b', levelId: 1, sanMoves: CHECK_MOVES, resigned: false });

  const checked: Locator = marks(page, '.check');
  await expect(checked).toHaveCount(1);
  expect(await squaresOf(page, '.check', 'b')).toEqual(['e8']);
  expect(await styleOf(checked, 'background-image')).not.toBe('none');
});

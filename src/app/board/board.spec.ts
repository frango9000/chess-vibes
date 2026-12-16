import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Color, Square } from 'chess.js';
import type { Mock } from 'vitest';
import { START_FEN, newGame, playMove, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput, Position } from '../core/game/game';
import type { EditPiece } from '../core/game/edit';
import { Board, CHESSGROUND } from './board';
import { LONG_PRESS_MS, LONG_PRESS_SLOP_PX } from './board-config';
import type { BoardView, SquareEdit } from './board-config';

const PROMOTION_MOVES: readonly string[] = ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6'];

interface FakeApi {
  readonly set: Mock<(config: Config) => void>;
  readonly destroy: Mock<() => void>;
  readonly cancelMove: Mock<() => void>;
  readonly state: { selected: Key | undefined };
}

interface Harness {
  readonly fixture: ComponentFixture<Board>;
  readonly api: FakeApi;
  readonly configs: Config[];
  readonly elements: HTMLElement[];
  readonly moves: MoveInput[];
  readonly edits: SquareEdit[];
}

function viewOf(record: GameRecord): BoardView {
  const position: Position = positionOf(record);
  return {
    fen: position.fen,
    orientation: 'w',
    turn: position.turn,
    movableColor: position.turn,
    legalMoves: position.legalMoves,
    lastMove: position.lastMove,
    inCheck: position.inCheck,
    paused: false,
  };
}

function recordOf(sanMoves: readonly string[]): GameRecord {
  return { ...newGame('w', 3), segments: [{ startFen: START_FEN, sanMoves }] };
}

const BOARD_SIZE_PX: number = 400;
const SQUARE_PX: number = BOARD_SIZE_PX / 8;
const FILES: string = 'abcdefgh';

function boardElement(): HTMLElement {
  const board: HTMLElement = document.createElement('cg-board');
  board.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, BOARD_SIZE_PX, BOARD_SIZE_PX);
  return board;
}

function setup(
  view: BoardView,
  matchMedia: Window['matchMedia'] | undefined = undefined,
  debug: boolean = false,
): Harness {
  const api: FakeApi = {
    set: vi.fn<(config: Config) => void>(),
    destroy: vi.fn<() => void>(),
    cancelMove: vi.fn<() => void>(),
    state: { selected: undefined },
  };
  const configs: Config[] = [];
  const elements: HTMLElement[] = [];
  vi.stubGlobal('matchMedia', matchMedia);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CHESSGROUND,
        useValue: (element: HTMLElement, config?: Config): Api => {
          elements.push(element);
          element.appendChild(boardElement());
          if (config !== undefined) {
            configs.push(config);
          }
          return api as unknown as Api;
        },
      },
    ],
  });
  const fixture: ComponentFixture<Board> = TestBed.createComponent(Board);
  const moves: MoveInput[] = [];
  fixture.componentInstance.moved.subscribe((move: MoveInput): void => {
    moves.push(move);
  });
  const edits: SquareEdit[] = [];
  fixture.componentInstance.edited.subscribe((edit: SquareEdit): void => {
    edits.push(edit);
  });
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('debug', debug);
  fixture.detectChanges();
  return { fixture, api, configs, elements, moves, edits };
}

function userMove(harness: Harness, from: Key, to: Key): void {
  const move: ((orig: Key, dest: Key) => void) | undefined = harness.configs[0].events?.move;
  if (move === undefined) {
    throw new Error('chessground config has no move handler');
  }
  move(from, to);
  harness.fixture.detectChanges();
}

function hold(harness: Harness, square: Square): void {
  const select: ((key: Key) => void) | undefined = harness.configs[0].events?.select;
  if (select === undefined) {
    throw new Error('chessground config has no select handler');
  }
  harness.api.state.selected = square;
  select(square);
}

type PointerType = 'pointerdown' | 'pointermove' | 'pointerleave' | 'pointerup' | 'pointercancel';

interface Point {
  readonly x: number;
  readonly y: number;
}

function centerOf(square: Square, orientation: Color = 'w'): Point {
  const file: number = FILES.indexOf(square[0]);
  const rank: number = Number(square[1]) - 1;
  const column: number = orientation === 'w' ? file : 7 - file;
  const row: number = orientation === 'w' ? 7 - rank : rank;
  return { x: (column + 0.5) * SQUARE_PX, y: (row + 0.5) * SQUARE_PX };
}

function pointerAt(harness: Harness, type: PointerType, point: Point, pointerType: string): void {
  harness.elements[0].dispatchEvent(
    new PointerEvent(type, { pointerType, clientX: point.x, clientY: point.y }),
  );
}

function pointer(
  harness: Harness,
  type: PointerType,
  square: Square,
  orientation: Color = 'w',
  pointerType: string = 'mouse',
): void {
  pointerAt(harness, type, centerOf(square, orientation), pointerType);
}

function contextMenu(harness: Harness, square: Square, orientation: Color = 'w'): MouseEvent {
  const point: Point = centerOf(square, orientation);
  const event: MouseEvent = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: point.x,
    clientY: point.y,
  });
  harness.elements[0].dispatchEvent(event);
  harness.fixture.detectChanges();
  return event;
}

function editMenus(fixture: ComponentFixture<Board>): HTMLElement[] {
  return Array.from(fixture.nativeElement.querySelectorAll('app-edit-menu'));
}

function pick(fixture: ComponentFixture<Board>, testId: string): void {
  const entry: HTMLButtonElement | null = fixture.nativeElement.querySelector(
    `[data-testid="${testId}"]`,
  );
  if (entry === null) {
    throw new Error(`No menu entry ${testId}`);
  }
  entry.click();
  fixture.detectChanges();
}

function customOf(api: FakeApi): Map<Key, string> {
  return lastSetConfig(api).highlight?.custom ?? new Map<Key, string>();
}

function buttons(fixture: ComponentFixture<Board>): HTMLButtonElement[] {
  return Array.from(fixture.nativeElement.querySelectorAll('button'));
}

function buttonNamed(fixture: ComponentFixture<Board>, name: string): HTMLButtonElement {
  const found: HTMLButtonElement | undefined = buttons(fixture).find(
    (button: HTMLButtonElement): boolean => button.textContent?.trim() === name,
  );
  if (found === undefined) {
    throw new Error(`No button named ${name}`);
  }
  return found;
}

function lastSetConfig(api: FakeApi): Config {
  const calls: Config[][] = api.set.mock.calls;
  return calls[calls.length - 1][0];
}

describe('Board', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should create chessground on a host element with the view config when rendered', () => {
    const view: BoardView = viewOf(recordOf([]));

    const harness: Harness = setup(view);

    expect(harness.configs).toHaveLength(1);
    expect(harness.configs[0].fen).toBe(view.fen);
    expect(harness.configs[0].animation?.enabled).toBe(true);
    expect(harness.fixture.nativeElement.contains(harness.elements[0])).toBe(true);
  });

  it('should turn animation off when the user prefers reduced motion', () => {
    const query: Window['matchMedia'] = ((media: string): MediaQueryList =>
      ({
        matches: media === '(prefers-reduced-motion: reduce)',
      }) as MediaQueryList) as Window['matchMedia'];

    const harness: Harness = setup(viewOf(recordOf([])), query);

    expect(harness.configs[0].animation?.enabled).toBe(false);
  });

  it('should treat motion as allowed when matchMedia is missing', () => {
    const harness: Harness = setup(viewOf(recordOf([])), undefined);

    expect(harness.configs[0].animation?.enabled).toBe(true);
  });

  it('should emit the move when the user makes a normal move', () => {
    const harness: Harness = setup(viewOf(recordOf([])));

    userMove(harness, 'e2', 'e4');

    expect(harness.moves).toEqual([{ from: 'e2', to: 'e4' }]);
    expect(buttons(harness.fixture)).toHaveLength(0);
  });

  it('should show the real position again when the parent rejects the move', async () => {
    const view: BoardView = viewOf(recordOf([]));
    const harness: Harness = setup(view);
    harness.api.set.mockClear();

    userMove(harness, 'e2', 'e4');
    await harness.fixture.whenStable();

    expect(lastSetConfig(harness.api).fen).toBe(view.fen);
  });

  it('should push the new position when the parent accepts the move', async () => {
    const harness: Harness = setup(viewOf(recordOf([])));
    const next: BoardView = viewOf(playMove(recordOf([]), { from: 'e2', to: 'e4' }));
    harness.api.set.mockClear();

    userMove(harness, 'e2', 'e4');
    harness.fixture.componentRef.setInput('view', next);
    harness.fixture.detectChanges();
    await harness.fixture.whenStable();

    expect(lastSetConfig(harness.api).fen).toBe(next.fen);
    expect(lastSetConfig(harness.api).lastMove).toEqual(['e2', 'e4']);
  });

  it('should emit nothing and resync when a late move is no longer legal in the current view', () => {
    const harness: Harness = setup(viewOf(recordOf([])));
    const next: BoardView = viewOf(recordOf(['e4']));
    harness.fixture.componentRef.setInput('view', next);
    harness.fixture.detectChanges();
    harness.api.set.mockClear();

    userMove(harness, 'e2', 'e4');

    expect(harness.moves).toEqual([]);
    expect(lastSetConfig(harness.api).fen).toBe(next.fen);
  });

  it('should emit nothing and resync when a move arrives while nobody may move', () => {
    const view: BoardView = { ...viewOf(recordOf([])), movableColor: null };
    const harness: Harness = setup(view);
    harness.api.set.mockClear();

    userMove(harness, 'e2', 'e4');

    expect(harness.moves).toEqual([]);
    expect(lastSetConfig(harness.api).fen).toBe(view.fen);
  });

  it('should ignore a move callback when the component is already destroyed', () => {
    const harness: Harness = setup(viewOf(recordOf([])));
    harness.fixture.destroy();
    harness.api.set.mockClear();

    userMove(harness, 'e2', 'e4');

    expect(harness.moves).toEqual([]);
    expect(harness.api.set).not.toHaveBeenCalled();
  });

  it('should show the picker and not emit when a pawn reaches the last rank', () => {
    const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));

    userMove(harness, 'g7', 'g8');

    expect(harness.moves).toEqual([]);
    expect(
      buttons(harness.fixture).map((b: HTMLButtonElement): string | undefined =>
        b.textContent?.trim(),
      ),
    ).toEqual(['Queen', 'Rook', 'Bishop', 'Knight', 'Cancel']);
  });

  it('should lock the board while the picker is open', () => {
    const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));
    harness.api.set.mockClear();

    userMove(harness, 'g7', 'g8');

    expect(harness.api.set).toHaveBeenCalledTimes(1);
    expect(lastSetConfig(harness.api)).toHaveProperty('movable.color', undefined);
  });

  it('should emit the move with the chosen piece when the user picks a promotion', () => {
    const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));
    userMove(harness, 'g7', 'g8');

    buttonNamed(harness.fixture, 'Knight').click();
    harness.fixture.detectChanges();

    expect(harness.moves).toEqual([{ from: 'g7', to: 'g8', promotion: 'n' }]);
    expect(buttons(harness.fixture)).toHaveLength(0);
  });

  it('should emit a promotion by capture when the user captures on the last rank', () => {
    const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));
    userMove(harness, 'g7', 'h8');

    buttonNamed(harness.fixture, 'Queen').click();

    expect(harness.moves).toEqual([{ from: 'g7', to: 'h8', promotion: 'q' }]);
  });

  it('should emit nothing and restore the board when the user cancels the picker', () => {
    const view: BoardView = viewOf(recordOf(PROMOTION_MOVES));
    const harness: Harness = setup(view);
    userMove(harness, 'g7', 'g8');
    harness.api.set.mockClear();

    buttonNamed(harness.fixture, 'Cancel').click();
    harness.fixture.detectChanges();

    expect(harness.moves).toEqual([]);
    expect(harness.api.set).toHaveBeenCalled();
    expect(lastSetConfig(harness.api).fen).toBe(view.fen);
    expect(lastSetConfig(harness.api).movable?.color).toBe('white');
    expect(buttons(harness.fixture)).toHaveLength(0);
  });

  it('should close the picker and unlock the board with the new view when the view changes while it is open', () => {
    const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));
    const next: BoardView = viewOf(recordOf([]));
    userMove(harness, 'g7', 'g8');

    harness.fixture.componentRef.setInput('view', next);
    harness.fixture.detectChanges();

    expect(buttons(harness.fixture)).toHaveLength(0);
    expect(lastSetConfig(harness.api).fen).toBe(next.fen);
    expect(lastSetConfig(harness.api).movable?.color).toBe('white');
  });

  it('should call set with the full config when the view changes', () => {
    const harness: Harness = setup(viewOf(recordOf([])));
    const next: BoardView = viewOf(recordOf(['e4']));
    harness.api.set.mockClear();

    harness.fixture.componentRef.setInput('view', next);
    harness.fixture.detectChanges();

    expect(harness.api.set).toHaveBeenCalledTimes(1);
    expect(lastSetConfig(harness.api).fen).toBe(next.fen);
    expect(lastSetConfig(harness.api).turnColor).toBe('black');
    expect(lastSetConfig(harness.api).lastMove).toEqual(['e2', 'e4']);
  });

  it('should destroy chessground when the component is destroyed', () => {
    const harness: Harness = setup(viewOf(recordOf([])));

    harness.fixture.destroy();

    expect(harness.api.destroy).toHaveBeenCalledTimes(1);
  });

  describe('hints', () => {
    const AFTER_E4_D5: readonly string[] = ['e4', 'd5'];

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should mark the risky destinations when a piece is held', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));

      hold(harness, 'f1');

      expect(customOf(harness.api)).toEqual(
        new Map<Key, string>([
          ['a6', 'risky'],
          ['c4', 'risky'],
        ]),
      );
    });

    it('should outline the attackers when the mouse points at a risky destination of the held piece', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');

      pointer(harness, 'pointermove', 'c4');

      expect(customOf(harness.api).get('d5')).toBe('attacker');
      expect(customOf(harness.api).get('c4')).toBe('risky');
    });

    it('should not preview moves when a piece is held and the mouse points at another piece', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');

      pointer(harness, 'pointermove', 'g8');

      expect(customOf(harness.api).has('f6')).toBe(false);
    });

    it('should preview the moves of the pointed piece when nothing is held', () => {
      const harness: Harness = setup(viewOf(recordOf([])));

      pointer(harness, 'pointermove', 'g8');

      expect(customOf(harness.api)).toEqual(
        new Map<Key, string>([
          ['f6', 'preview'],
          ['h6', 'preview'],
        ]),
      );
    });

    it('should mark a capture in the preview with the oc class when the pointed piece can capture', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));

      pointer(harness, 'pointermove', 'e4');

      expect(customOf(harness.api)).toEqual(
        new Map<Key, string>([
          ['d5', 'preview oc'],
          ['e5', 'preview'],
        ]),
      );
    });

    it('should preview the moves when nobody may move', () => {
      const harness: Harness = setup({ ...viewOf(recordOf([])), movableColor: null });

      pointer(harness, 'pointermove', 'g8');

      expect(customOf(harness.api).get('f6')).toBe('preview');
      expect(customOf(harness.api).get('h6')).toBe('preview');
    });

    it('should change nothing when the pointer is a touch', () => {
      const harness: Harness = setup(viewOf(recordOf([])));
      harness.api.set.mockClear();

      pointer(harness, 'pointermove', 'g8', 'w', 'touch');

      expect(harness.api.set).not.toHaveBeenCalled();
    });

    it('should clear the attackers and the preview when the pointer leaves the board', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      pointer(harness, 'pointermove', 'g8');
      hold(harness, 'f1');
      pointer(harness, 'pointermove', 'c4');

      pointer(harness, 'pointerleave', 'c4');

      expect(customOf(harness.api)).toEqual(
        new Map<Key, string>([
          ['a6', 'risky'],
          ['c4', 'risky'],
        ]),
      );
    });

    it('should clear the preview when the pointer leaves the board and nothing is held', () => {
      const harness: Harness = setup(viewOf(recordOf([])));
      pointer(harness, 'pointermove', 'g8');

      pointer(harness, 'pointerleave', 'g8');

      expect(customOf(harness.api).size).toBe(0);
    });

    it('should clear every hint when the view changes', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');
      pointer(harness, 'pointermove', 'c4');

      harness.fixture.componentRef.setInput('view', viewOf(recordOf(['e4', 'd5', 'Bc4'])));
      harness.fixture.detectChanges();

      expect(customOf(harness.api).size).toBe(0);
      expect(lastSetConfig(harness.api)).toHaveProperty('selected', undefined);
    });

    it('should preview again when the held piece was released without a selection event', () => {
      const harness: Harness = setup(viewOf(recordOf([])));
      hold(harness, 'e2');

      harness.api.state.selected = undefined;
      pointer(harness, 'pointermove', 'g8');

      expect(customOf(harness.api).get('f6')).toBe('preview');
      expect(customOf(harness.api).has('e3')).toBe(false);
    });

    it('should drop the risky marks when the held piece is released on a later selection', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');

      harness.api.state.selected = undefined;
      harness.configs[0].events?.select?.('h5');

      expect(customOf(harness.api).size).toBe(0);
    });

    it('should clear the hints when the user makes a move', () => {
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');

      harness.api.state.selected = undefined;
      userMove(harness, 'f1', 'c4');

      expect(customOf(harness.api).size).toBe(0);
    });

    it('should hide the hints when a promotion picker opens', () => {
      const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)));
      hold(harness, 'g7');

      harness.api.state.selected = undefined;
      userMove(harness, 'g7', 'g8');

      expect(customOf(harness.api).size).toBe(0);
    });

    it('should do nothing when a hint event arrives after the component is destroyed', () => {
      const harness: Harness = setup(viewOf(recordOf([])));
      harness.fixture.destroy();
      harness.api.set.mockClear();

      pointer(harness, 'pointermove', 'g8');
      harness.configs[0].events?.select?.('e2');

      expect(harness.api.set).not.toHaveBeenCalled();
    });

    it('should map the pointer through the board orientation when black is at the bottom', () => {
      const view: BoardView = { ...viewOf(recordOf(['e4', 'h5'])), orientation: 'b' };
      const harness: Harness = setup(view);

      pointer(harness, 'pointermove', 'h8', 'b');

      expect(customOf(harness.api)).toEqual(
        new Map<Key, string>([
          ['h6', 'preview'],
          ['h7', 'preview'],
        ]),
      );
    });

    it('should refresh the hints after the pointer is released when a drag ended', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf(AFTER_E4_D5)));
      hold(harness, 'f1');
      pointer(harness, 'pointermove', 'g8');
      harness.api.state.selected = undefined;

      pointer(harness, 'pointerup', 'g8');
      vi.runAllTimers();

      expect(customOf(harness.api).get('f6')).toBe('preview');
    });
  });
  describe('debug mode', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
      document.body.innerHTML = '';
    });

    function pausedView(): BoardView {
      return { ...viewOf(recordOf(['e4', 'd5'])), movableColor: null, paused: true };
    }

    function longPress(harness: Harness, square: Square): void {
      pointer(harness, 'pointerdown', square, 'w', 'touch');
      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();
    }

    it('should not prevent the context menu when debug mode is off', () => {
      const harness: Harness = setup(viewOf(recordOf([])));

      const event: MouseEvent = contextMenu(harness, 'e4');

      expect(event.defaultPrevented).toBe(false);
      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should not open a menu on a long press when debug mode is off', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])));

      longPress(harness, 'e2');

      expect(editMenus(harness.fixture)).toHaveLength(0);
      expect(harness.api.cancelMove).not.toHaveBeenCalled();
    });

    it('should open the edit menu for the right-clicked square when debug mode is on', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);

      const event: MouseEvent = contextMenu(harness, 'e4');

      expect(event.defaultPrevented).toBe(true);
      expect(
        editMenus(harness.fixture).map((menu: HTMLElement) => menu.getAttribute('aria-label')),
      ).toEqual(['Edit square e4']);
    });

    it('should open the edit menu for the right-clicked square when black is at the bottom', () => {
      const view: BoardView = { ...viewOf(recordOf([])), orientation: 'b' };
      const harness: Harness = setup(view, undefined, true);

      contextMenu(harness, 'c7', 'b');

      expect(editMenus(harness.fixture)[0].getAttribute('aria-label')).toBe('Edit square c7');
    });

    it('should emit the chosen piece when a menu entry is picked', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      contextMenu(harness, 'd8');
      pick(harness.fixture, 'edit-empty');
      contextMenu(harness, 'e4');

      pick(harness.fixture, 'edit-b-q');

      const expected: readonly SquareEdit[] = [
        { square: 'd8', piece: null },
        { square: 'e4', piece: { color: 'b', type: 'q' } satisfies EditPiece },
      ];
      expect(harness.edits).toEqual(expected);
      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should open the menu for the pressed square when a touch is held long enough', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);

      longPress(harness, 'g1');

      expect(editMenus(harness.fixture)[0].getAttribute('aria-label')).toBe('Edit square g1');
    });

    it('should release the pressed piece when a long press opens the menu', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      harness.api.set.mockClear();

      longPress(harness, 'g1');

      expect(harness.api.cancelMove).toHaveBeenCalledTimes(1);
      expect(lastSetConfig(harness.api)).toHaveProperty('selected', undefined);
    });

    it('should not open the menu when the touch ends before the long press', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'g1', 'w', 'touch');

      pointer(harness, 'pointerup', 'g1', 'w', 'touch');
      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should open one menu when a long press is followed by a context menu event', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      longPress(harness, 'g1');

      const event: MouseEvent = contextMenu(harness, 'g1');

      expect(event.defaultPrevented).toBe(true);
      expect(editMenus(harness.fixture)).toHaveLength(1);
      expect(harness.api.cancelMove).toHaveBeenCalledTimes(1);
    });

    it('should open one menu when a context menu event comes before the long press fires', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'g1', 'w', 'touch');
      contextMenu(harness, 'g1');

      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(1);
      expect(harness.api.cancelMove).toHaveBeenCalledTimes(1);
    });

    it('should not open the menu when the finger moves during a long press', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      const start: Point = centerOf('g1');
      pointerAt(harness, 'pointerdown', start, 'touch');

      pointerAt(
        harness,
        'pointermove',
        { x: start.x + LONG_PRESS_SLOP_PX + 1, y: start.y },
        'touch',
      );
      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should still open the menu when the finger moves within the slop', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      const start: Point = centerOf('g1');
      pointerAt(harness, 'pointerdown', start, 'touch');

      pointerAt(harness, 'pointermove', { x: start.x + LONG_PRESS_SLOP_PX, y: start.y }, 'touch');
      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(1);
    });

    it('should close the menu on Escape', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      contextMenu(harness, 'e4');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(0);
      expect(harness.edits).toEqual([]);
    });

    it('should close the edit menu when the position changes', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      contextMenu(harness, 'e4');

      harness.fixture.componentRef.setInput('view', viewOf(recordOf(['e4'])));
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should keep the edit menu open when the view changes but the position does not', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      contextMenu(harness, 'e4');

      harness.fixture.componentRef.setInput('view', {
        ...viewOf(recordOf([])),
        movableColor: null,
      });
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(1);
    });

    it('should close the menu when debug mode is switched off', () => {
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      contextMenu(harness, 'e4');

      harness.fixture.componentRef.setInput('debug', false);
      harness.fixture.detectChanges();

      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should close the promotion picker as a cancel when the menu opens', () => {
      const view: BoardView = viewOf(recordOf(PROMOTION_MOVES));
      const harness: Harness = setup(view, undefined, true);
      userMove(harness, 'g7', 'g8');

      contextMenu(harness, 'a1');

      expect(harness.moves).toEqual([]);
      expect(buttonNamed(harness.fixture, 'Empty')).toBeDefined();
      expect(() => buttonNamed(harness.fixture, 'Cancel')).toThrow();
      expect(lastSetConfig(harness.api).movable?.color).toBe('white');
    });

    it('should open the menu for the square under the promotion picker when it is right-clicked', () => {
      const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)), undefined, true);
      userMove(harness, 'g7', 'g8');
      const picker: HTMLElement = harness.fixture.nativeElement.querySelector('.promotion-picker');
      const point: Point = centerOf('a1');
      const event: MouseEvent = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: point.x,
        clientY: point.y,
      });

      picker.dispatchEvent(event);
      harness.fixture.detectChanges();

      expect(event.defaultPrevented).toBe(true);
      expect(harness.fixture.nativeElement.querySelector('.promotion-picker')).toBeNull();
      expect(editMenus(harness.fixture)[0].getAttribute('aria-label')).toBe('Edit square a1');
    });

    it('should not emit a move when a long press starts on a destination of the selected piece', () => {
      vi.useFakeTimers();
      const view: BoardView = viewOf(recordOf([]));
      const harness: Harness = setup(view, undefined, true);
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');
      userMove(harness, 'e2', 'e4');

      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();
      pointer(harness, 'pointerup', 'e4', 'w', 'touch');

      expect(harness.moves).toEqual([]);
      expect(editMenus(harness.fixture)[0].getAttribute('aria-label')).toBe('Edit square e4');
      expect(lastSetConfig(harness.api).fen).toBe(view.fen);
    });

    it('should emit the move on release when a short tap lands on a destination in debug mode', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');
      userMove(harness, 'e2', 'e4');
      const beforeRelease: readonly MoveInput[] = [...harness.moves];

      pointer(harness, 'pointerup', 'e4', 'w', 'touch');

      expect(beforeRelease).toEqual([]);
      expect(harness.moves).toEqual([{ from: 'e2', to: 'e4' }]);
      expect(editMenus(harness.fixture)).toHaveLength(0);
    });

    it('should emit the held move when the touch press is cancelled', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');
      userMove(harness, 'e2', 'e4');
      const beforeCancel: readonly MoveInput[] = [...harness.moves];

      pointer(harness, 'pointercancel', 'e4', 'w', 'touch');

      expect(beforeCancel).toEqual([]);
      expect(harness.moves).toEqual([{ from: 'e2', to: 'e4' }]);
    });

    it('should drop the held move without emitting when the board is destroyed during the press', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');
      userMove(harness, 'e2', 'e4');
      const warn: Mock<(...data: unknown[]) => void> = vi
        .spyOn(console, 'warn')
        .mockImplementation((): void => undefined);

      harness.fixture.destroy();

      expect(harness.moves).toEqual([]);
      expect(warn).not.toHaveBeenCalled();
      expect(harness.api.destroy).toHaveBeenCalledTimes(1);
    });

    it('should emit the held move when debug mode is switched off during the press', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf([])), undefined, true);
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');
      userMove(harness, 'e2', 'e4');
      const beforeDebugOff: readonly MoveInput[] = [...harness.moves];

      harness.fixture.componentRef.setInput('debug', false);
      harness.fixture.detectChanges();

      expect(beforeDebugOff).toEqual([]);
      expect(harness.moves).toEqual([{ from: 'e2', to: 'e4' }]);
    });

    it('should show the promotion picker on release when a held move promotes', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)), undefined, true);
      pointer(harness, 'pointerdown', 'g8', 'w', 'touch');
      userMove(harness, 'g7', 'g8');
      const pickerBeforeRelease: HTMLElement | null =
        harness.fixture.nativeElement.querySelector('.promotion-picker');

      pointer(harness, 'pointerup', 'g8', 'w', 'touch');
      harness.fixture.detectChanges();

      expect(pickerBeforeRelease).toBeNull();
      expect(buttonNamed(harness.fixture, 'Queen')).toBeDefined();
      expect(harness.moves).toEqual([]);
    });

    it('should drop the held promotion and show no picker when a long press opens the menu', () => {
      vi.useFakeTimers();
      const harness: Harness = setup(viewOf(recordOf(PROMOTION_MOVES)), undefined, true);
      pointer(harness, 'pointerdown', 'g8', 'w', 'touch');
      userMove(harness, 'g7', 'g8');

      vi.advanceTimersByTime(LONG_PRESS_MS);
      harness.fixture.detectChanges();
      pointer(harness, 'pointerup', 'g8', 'w', 'touch');
      harness.fixture.detectChanges();

      expect(harness.fixture.nativeElement.querySelector('.promotion-picker')).toBeNull();
      expect(editMenus(harness.fixture)[0].getAttribute('aria-label')).toBe('Edit square g8');
      expect(harness.moves).toEqual([]);
    });

    it('should emit a touch move at once when debug mode is off', () => {
      const harness: Harness = setup(viewOf(recordOf([])));
      pointer(harness, 'pointerdown', 'e4', 'w', 'touch');

      userMove(harness, 'e2', 'e4');

      expect(harness.moves).toEqual([{ from: 'e2', to: 'e4' }]);
    });

    it('should clear the hint marks when the menu opens', () => {
      const harness: Harness = setup(viewOf(recordOf(['e4', 'd5'])), undefined, true);
      hold(harness, 'f1');

      contextMenu(harness, 'a1');

      expect(customOf(harness.api).size).toBe(0);
    });

    it('should compute no hints when the view is paused', () => {
      const harness: Harness = setup(pausedView(), undefined, true);

      pointer(harness, 'pointermove', 'g8');
      hold(harness, 'f1');
      pointer(harness, 'pointermove', 'c4');

      const marked: number[] = harness.api.set.mock.calls.map(
        ([config]: [Config]): number => config.highlight?.custom?.size ?? 0,
      );
      expect(marked.every((size: number): boolean => size === 0)).toBe(true);
    });
  });
});

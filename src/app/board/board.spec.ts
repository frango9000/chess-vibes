import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Color, Square } from 'chess.js';
import type { Mock } from 'vitest';
import { START_FEN, newGame, playMove, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput, Position } from '../core/game/game';
import { Board, CHESSGROUND } from './board';
import type { BoardView } from './board-config';

const PROMOTION_MOVES: readonly string[] = ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6'];

interface FakeApi {
  readonly set: Mock<(config: Config) => void>;
  readonly destroy: Mock<() => void>;
  readonly state: { selected: Key | undefined };
}

interface Harness {
  readonly fixture: ComponentFixture<Board>;
  readonly api: FakeApi;
  readonly configs: Config[];
  readonly elements: HTMLElement[];
  readonly moves: MoveInput[];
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

function setup(view: BoardView, matchMedia: Window['matchMedia'] | undefined = undefined): Harness {
  const api: FakeApi = {
    set: vi.fn<(config: Config) => void>(),
    destroy: vi.fn<() => void>(),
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
  fixture.componentRef.setInput('view', view);
  fixture.detectChanges();
  return { fixture, api, configs, elements, moves };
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

function pointer(
  harness: Harness,
  type: 'pointermove' | 'pointerleave' | 'pointerup',
  square: Square,
  orientation: Color = 'w',
  pointerType: string = 'mouse',
): void {
  const file: number = FILES.indexOf(square[0]);
  const rank: number = Number(square[1]) - 1;
  const column: number = orientation === 'w' ? file : 7 - file;
  const row: number = orientation === 'w' ? 7 - rank : rank;
  harness.elements[0].dispatchEvent(
    new PointerEvent(type, {
      pointerType,
      clientX: (column + 0.5) * SQUARE_PX,
      clientY: (row + 0.5) * SQUARE_PX,
    }),
  );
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
});

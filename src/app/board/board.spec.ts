import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Mock } from 'vitest';
import { newGame, playMove, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput, Position } from '../core/game/game';
import { Board, CHESSGROUND } from './board';
import type { BoardView } from './board-config';

const PROMOTION_MOVES: readonly string[] = ['h4', 'g5', 'hxg5', 'h6', 'gxh6', 'Bg7', 'hxg7', 'Nf6'];

interface FakeApi {
  readonly set: Mock<(config: Config) => void>;
  readonly destroy: Mock<() => void>;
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
  return { ...newGame('w', 3), sanMoves };
}

function setup(view: BoardView, matchMedia: Window['matchMedia'] | undefined = undefined): Harness {
  const api: FakeApi = {
    set: vi.fn<(config: Config) => void>(),
    destroy: vi.fn<() => void>(),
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
});

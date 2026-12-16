import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DebugElement } from '@angular/core';
import type { Api } from '@lichess-org/chessground/api';
import type { Color } from 'chess.js';
import type { Mock } from 'vitest';
import { Board, CHESSGROUND } from '../board/board';
import type { BoardView } from '../board/board-config';
import { EngineError } from '../core/engine/uci-client';
import type { SearchResult } from '../core/engine/uci-client';
import { fromUci, newGame } from '../core/game/game';
import type { GameRecord, MoveInput } from '../core/game/game';
import { saveGame, saveSettings } from '../core/storage/storage';
import type { KeyValueStore, Settings } from '../core/storage/storage';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { EngineGateway } from '../engine/engine-gateway';
import { Play } from './play';
import { KEY_VALUE_STORE, PlayStore } from './play-store';

class MemoryStore implements KeyValueStore {
  private readonly items: Map<string, string> = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

class SilentGateway implements EngineGateway {
  constructor(private readonly failure: Error | null = null) {}

  search(): Promise<SearchResult> {
    return this.failure === null
      ? new Promise<SearchResult>((): void => undefined)
      : Promise.reject(this.failure);
  }

  cancel(): void {
    return;
  }
}

interface Harness {
  readonly fixture: ComponentFixture<Play>;
  readonly store: PlayStore;
}

function recordOf(
  playerColor: Color,
  sanMoves: readonly string[],
  levelId: number = 3,
): GameRecord {
  return { ...newGame(playerColor, levelId), sanMoves };
}

function setup(
  record: GameRecord | null,
  gateway: EngineGateway = new SilentGateway(),
  settings: Settings | null = null,
): Harness {
  const storage: MemoryStore = new MemoryStore();
  saveGame(storage, record);
  if (settings !== null) {
    saveSettings(storage, settings);
  }
  TestBed.configureTestingModule({
    providers: [
      { provide: ENGINE_GATEWAY, useValue: gateway },
      { provide: KEY_VALUE_STORE, useValue: storage },
      {
        provide: CHESSGROUND,
        useValue: (): Api => ({ set: vi.fn(), destroy: vi.fn() }) as unknown as Api,
      },
    ],
  });
  const store: PlayStore = TestBed.inject(PlayStore);
  const fixture: ComponentFixture<Play> = TestBed.createComponent(Play);
  fixture.detectChanges();
  return { fixture, store };
}

function element(harness: Harness, testId: string): HTMLElement {
  return harness.fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

function textOf(harness: Harness, testId: string): string {
  return (element(harness, testId).textContent ?? '').replace(/\s+/g, ' ').trim();
}

function boardView(harness: Harness): BoardView {
  const board: DebugElement = harness.fixture.debugElement.query(By.directive(Board));
  return (board.componentInstance as Board).view();
}

function click(harness: Harness, testId: string): void {
  element(harness, testId).click();
  harness.fixture.detectChanges();
}

describe('Play', () => {
  it('should restore the stored game once when created', () => {
    const restore: Mock<() => void> = vi.fn<() => void>();
    TestBed.configureTestingModule({
      providers: [
        { provide: KEY_VALUE_STORE, useValue: new MemoryStore() },
        { provide: ENGINE_GATEWAY, useValue: new SilentGateway() },
        {
          provide: CHESSGROUND,
          useValue: (): Api => ({ set: vi.fn(), destroy: vi.fn() }) as unknown as Api,
        },
      ],
    });
    vi.spyOn(TestBed.inject(PlayStore), 'restore').mockImplementation(restore);

    TestBed.createComponent(Play).detectChanges();

    expect(restore).toHaveBeenCalledTimes(1);
  });

  it('should name the opponent and its level when a level 3 game is stored', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    expect(textOf(harness, 'opponent-strip')).toContain('Computer · Level 3 of 8');
    expect(textOf(harness, 'opponent-strip')).not.toContain('thinking…');
  });

  it('should add thinking when the computer is choosing its move', () => {
    const harness: Harness = setup(recordOf('b', []));

    expect(textOf(harness, 'opponent-strip')).toContain('Computer · Level 3 of 8');
    expect(textOf(harness, 'opponent-strip')).toContain('thinking…');
  });

  it('should show your move on the player strip when it is the player turn', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    expect(textOf(harness, 'player-strip')).toContain('You · your move');
  });

  it('should show waiting on the player strip when the computer is to move', () => {
    const harness: Harness = setup(recordOf('b', []));

    expect(textOf(harness, 'player-strip')).toContain('You · waiting');
  });

  it('should show game over on the player strip when the player resigned', () => {
    const harness: Harness = setup({ ...recordOf('w', ['e4', 'e5']), resigned: true });

    expect(textOf(harness, 'player-strip')).toContain('You · game over');
  });

  it('should mark the latest move in the move list when moves were played', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5', 'Nf3']));

    const latest: HTMLElement[] = Array.from(
      element(harness, 'move-list').querySelectorAll('.latest'),
    );

    expect(latest.map((node: HTMLElement): string => node.textContent?.trim() ?? '')).toEqual([
      'Nf3',
    ]);
  });

  it('should forward the move to the store when the board emits one', () => {
    const harness: Harness = setup(recordOf('w', []));
    const playerMove: Mock<(move: MoveInput) => void> = vi
      .spyOn(harness.store, 'playerMove')
      .mockImplementation((): void => undefined);
    const move: MoveInput = fromUci('e2e4');

    harness.fixture.debugElement.query(By.directive(Board)).triggerEventHandler('moved', move);

    expect(playerMove).toHaveBeenCalledWith(move);
  });

  it('should let the player move only when it is their turn in a game being played', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    expect(boardView(harness).movableColor).toBe('w');
    expect(boardView(harness).legalMoves.length).toBeGreaterThan(0);
  });

  it('should lock the board when the computer is to move', () => {
    const harness: Harness = setup(recordOf('b', []));

    expect(boardView(harness).movableColor).toBeNull();
  });

  it('should lock the board when the game is over', () => {
    const harness: Harness = setup({ ...recordOf('w', ['e4', 'e5']), resigned: true });

    expect(boardView(harness).movableColor).toBeNull();
  });

  it('should show the start position and a locked board when no game exists', () => {
    const harness: Harness = setup(null);

    expect(boardView(harness).fen).toContain('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
    expect(boardView(harness).movableColor).toBeNull();
    expect(textOf(harness, 'player-strip')).toBe('You');
  });

  it('should orient the board to the player colour when playing black', () => {
    const harness: Harness = setup(recordOf('b', ['e4']));

    expect(boardView(harness).orientation).toBe('b');
  });

  it('should show one captured pawn on the player strip after exd5', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'd5', 'exd5']));

    const pieces: HTMLElement[] = Array.from(
      element(harness, 'player-strip').querySelectorAll('.piece'),
    );

    expect(
      pieces.map((piece: HTMLElement): string | null => piece.getAttribute('aria-label')),
    ).toEqual(['pawn']);
    expect(element(harness, 'opponent-strip').querySelectorAll('.piece')).toHaveLength(0);
  });

  it('should list the most valuable captured piece first when several were taken', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'd5', 'exd5', 'Nc6', 'Bb5', 'Qd6', 'Bxc6+', 'bxc6']),
    );

    const names: (string | null)[] = Array.from(
      element(harness, 'player-strip').querySelectorAll('.piece'),
    ).map((piece: Element): string | null => piece.getAttribute('aria-label'));

    expect(names).toEqual(['knight', 'pawn']);
    expect(element(harness, 'opponent-strip').querySelectorAll('.piece')).toHaveLength(1);
  });

  it('should disable take back when the player has not moved yet', () => {
    const harness: Harness = setup(recordOf('w', []));

    expect((element(harness, 'take-back') as HTMLButtonElement).disabled).toBe(true);
  });

  it('should disable take back when the computer is thinking', () => {
    const harness: Harness = setup(recordOf('w', ['e4']));

    expect((element(harness, 'take-back') as HTMLButtonElement).disabled).toBe(true);
  });

  it('should take back through the store when the player has moved and it is their turn', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const takeBack: Mock<() => void> = vi
      .spyOn(harness.store, 'takeBack')
      .mockImplementation((): void => undefined);

    click(harness, 'take-back');

    expect(takeBack).toHaveBeenCalledTimes(1);
  });

  it('should disable resign when the game is over', () => {
    const harness: Harness = setup({ ...recordOf('w', ['e4', 'e5']), resigned: true });

    expect((element(harness, 'resign') as HTMLButtonElement).disabled).toBe(true);
  });

  it('should resign through the store when resign is clicked during a game', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const resign: Mock<() => void> = vi
      .spyOn(harness.store, 'resign')
      .mockImplementation((): void => undefined);

    click(harness, 'resign');

    expect(resign).toHaveBeenCalledTimes(1);
  });

  it('should start a game with the last level and colour when new game is clicked', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']), new SilentGateway(), {
      soundOn: true,
      boardFlipped: false,
      lastLevelId: 5,
      lastColorChoice: 'b',
    });
    const startNewGame: Mock<(choice: Color | 'random', levelId: number) => void> = vi
      .spyOn(harness.store, 'startNewGame')
      .mockImplementation((): void => undefined);

    click(harness, 'new-game');

    expect(startNewGame).toHaveBeenCalledWith('b', 5);
  });

  it('should offer a retry when the engine failed', async () => {
    const harness: Harness = setup(
      recordOf('b', []),
      new SilentGateway(new EngineError('engine did not start')),
    );
    await vi.waitFor((): void => expect(harness.store.engineError()).toBe(true));
    const retry: Mock<() => void> = vi
      .spyOn(harness.store, 'retryEngine')
      .mockImplementation((): void => undefined);
    harness.fixture.detectChanges();

    click(harness, 'engine-retry');

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('should keep the settings button on the page when rendered', () => {
    const harness: Harness = setup(null);

    expect(element(harness, 'settings')).not.toBeNull();
  });
});

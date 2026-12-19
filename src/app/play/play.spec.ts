import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { DebugElement } from '@angular/core';
import type { Api } from '@lichess-org/chessground/api';
import type { Color, Square } from 'chess.js';
import type { Mock } from 'vitest';
import { Board, CHESSGROUND } from '../board/board';
import type { BoardView } from '../board/board-config';
import { EngineError } from '../core/engine/uci-client';
import type { SearchResult } from '../core/engine/uci-client';
import { editSquare } from '../core/game/edit';
import type { EditPiece } from '../core/game/edit';
import { START_FEN, allMoves, fromUci, newGame } from '../core/game/game';
import type { GameRecord, MoveInput } from '../core/game/game';
import { DEFAULT_SETTINGS, saveGame, saveSettings } from '../core/storage/storage';
import type { KeyValueStore, Settings } from '../core/storage/storage';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { EngineGateway } from '../engine/engine-gateway';
import { Play, problemText } from './play';
import { KEY_VALUE_STORE, MIN_REPLY_DELAY_MS, PlayStore, RANDOM } from './play-store';
import { SoundPlayer } from './sound';
import type { SoundKind } from './sound';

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

class ReplyGateway implements EngineGateway {
  constructor(private readonly bestMove: string) {}

  search(): Promise<SearchResult> {
    return Promise.resolve({ bestMove: this.bestMove, candidates: [this.bestMove] });
  }

  cancel(): void {
    return;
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
  readonly play: Mock<(kind: SoundKind) => void>;
  readonly unlock: Mock<() => void>;
}

function recordOf(
  playerColor: Color,
  sanMoves: readonly string[],
  levelId: number = 3,
): GameRecord {
  return { ...newGame(playerColor, levelId), segments: [{ startFen: START_FEN, sanMoves }] };
}

const DEBUG_SETTINGS: Settings = { ...DEFAULT_SETTINGS, debugMode: true };

function pausedRecord(): GameRecord {
  return editSquare(recordOf('w', ['e4', 'e5']), 'e8', null);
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
  const play: Mock<(kind: SoundKind) => void> = vi.fn<(kind: SoundKind) => void>();
  const unlock: Mock<() => void> = vi.fn<() => void>();
  TestBed.configureTestingModule({
    providers: [
      { provide: ENGINE_GATEWAY, useValue: gateway },
      { provide: KEY_VALUE_STORE, useValue: storage },
      { provide: SoundPlayer, useValue: { play, unlock } },
      { provide: RANDOM, useValue: (): number => 0.99 },
      {
        provide: CHESSGROUND,
        useValue: (): Api => ({ set: vi.fn(), destroy: vi.fn() }) as unknown as Api,
      },
    ],
  });
  const store: PlayStore = TestBed.inject(PlayStore);
  const fixture: ComponentFixture<Play> = TestBed.createComponent(Play);
  fixture.detectChanges();
  return { fixture, store, play, unlock };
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

function dialog(harness: Harness, testId: string): HTMLDialogElement {
  return element(harness, testId) as HTMLDialogElement;
}

function resignGame(harness: Harness): void {
  harness.store.resign();
  harness.fixture.detectChanges();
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
        { provide: SoundPlayer, useValue: { play: vi.fn(), unlock: vi.fn() } },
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
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    resignGame(harness);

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
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    resignGame(harness);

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

  it('should show one captured pawn on the player strip when the player has captured a pawn', () => {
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
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    resignGame(harness);

    expect((element(harness, 'resign') as HTMLButtonElement).disabled).toBe(true);
  });

  it('should ask before resigning when resign is clicked during a game', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const resign: Mock<() => void> = vi.spyOn(harness.store, 'resign');

    click(harness, 'resign');

    expect(dialog(harness, 'confirm-dialog').open).toBe(true);
    expect(textOf(harness, 'confirm-dialog')).toContain('Resign this game?');
    expect(resign).not.toHaveBeenCalled();
  });

  it('should resign through the store when the resignation is confirmed', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const resign: Mock<() => void> = vi.spyOn(harness.store, 'resign');
    click(harness, 'resign');

    click(harness, 'confirm-yes');

    expect(resign).toHaveBeenCalledTimes(1);
    expect(dialog(harness, 'confirm-dialog').open).toBe(false);
  });

  it('should keep playing when the resignation is declined', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const resign: Mock<() => void> = vi.spyOn(harness.store, 'resign');
    click(harness, 'resign');

    click(harness, 'confirm-no');

    expect(resign).not.toHaveBeenCalled();
    expect(dialog(harness, 'confirm-dialog').open).toBe(false);
  });

  it('should ask before leaving the game when new game is clicked during a game', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const startNewGame: Mock<(choice: Color | 'random', levelId: number) => void> = vi.spyOn(
      harness.store,
      'startNewGame',
    );

    click(harness, 'new-game');

    expect(textOf(harness, 'confirm-dialog')).toContain(
      'Start a new game? The current game will be lost.',
    );
    expect(dialog(harness, 'confirm-dialog').open).toBe(true);
    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
    expect(startNewGame).not.toHaveBeenCalled();
  });

  it('should open the new game dialog when leaving the game is confirmed', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const startNewGame: Mock<(choice: Color | 'random', levelId: number) => void> = vi.spyOn(
      harness.store,
      'startNewGame',
    );
    click(harness, 'new-game');

    click(harness, 'confirm-yes');

    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
    expect(startNewGame).not.toHaveBeenCalled();
  });

  it('should keep the game when the new game dialog is cancelled after confirming', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    click(harness, 'new-game');
    click(harness, 'confirm-yes');

    click(harness, 'cancel');

    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
    expect(allMoves(harness.store.record() as GameRecord)).toEqual(['e4', 'e5']);
  });

  it('should skip the confirmation when new game is clicked after the game ended', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    resignGame(harness);
    dialog(harness, 'game-over-dialog').close();

    click(harness, 'new-game');

    expect(dialog(harness, 'confirm-dialog').open).toBe(false);
    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
  });

  it('should open the new game dialog by itself when there is no game', () => {
    const harness: Harness = setup(null);

    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
  });

  it('should not open the new game dialog when a game was restored', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
  });

  it('should leave the board empty with a new game button when the first dialog is closed', () => {
    const harness: Harness = setup(null);

    dialog(harness, 'new-game-dialog').close();
    harness.fixture.detectChanges();

    expect(harness.store.record()).toBeNull();
    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
    expect((element(harness, 'new-game') as HTMLButtonElement).disabled).toBe(false);
  });

  it('should open the new game dialog again when new game is clicked after it was closed', () => {
    const harness: Harness = setup(null);
    dialog(harness, 'new-game-dialog').close();

    click(harness, 'new-game');

    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
  });

  it('should start the game with the chosen colour and level when start is clicked', () => {
    const harness: Harness = setup(null, new SilentGateway(), {
      soundOn: true,
      boardFlipped: false,
      lastLevelId: 5,
      lastColorChoice: 'b',
      debugMode: false,
    });
    const startNewGame: Mock<(choice: Color | 'random', levelId: number) => void> = vi
      .spyOn(harness.store, 'startNewGame')
      .mockImplementation((): void => undefined);

    click(harness, 'start');

    expect(startNewGame).toHaveBeenCalledWith('b', 5);
    expect(harness.unlock).toHaveBeenCalled();
  });

  it('should open the game over dialog with the result when the player resigns', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    expect(dialog(harness, 'game-over-dialog').open).toBe(false);

    harness.store.resign();
    harness.fixture.detectChanges();

    expect(dialog(harness, 'game-over-dialog').open).toBe(true);
    expect(textOf(harness, 'game-over-dialog')).toContain('You resigned.');
  });

  it('should open the new game dialog by itself when a finished game was stored', () => {
    const harness: Harness = setup({ ...recordOf('w', ['e4', 'e5']), resigned: true });

    expect(harness.store.record()).toBeNull();
    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
    expect(dialog(harness, 'game-over-dialog').open).toBe(false);
  });

  it('should open the new game dialog when new game is clicked in the game over dialog', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    harness.store.resign();
    harness.fixture.detectChanges();

    click(harness, 'game-over-new-game');

    expect(dialog(harness, 'game-over-dialog').open).toBe(false);
    expect(dialog(harness, 'new-game-dialog').open).toBe(true);
  });

  it('should open the game over dialog again after the next game ends when it was closed', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    harness.store.resign();
    harness.fixture.detectChanges();
    dialog(harness, 'game-over-dialog').close();
    harness.store.startNewGame('w', 1);
    harness.fixture.detectChanges();

    harness.store.resign();
    harness.fixture.detectChanges();

    expect(dialog(harness, 'game-over-dialog').open).toBe(true);
  });

  it('should close a pending confirmation and show only the result when the computer ends the game', async () => {
    vi.useFakeTimers();
    try {
      const harness: Harness = setup(
        recordOf('b', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),
        new ReplyGateway('h5f7'),
      );
      click(harness, 'resign');
      expect(dialog(harness, 'confirm-dialog').open).toBe(true);

      await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
      harness.fixture.detectChanges();

      expect(dialog(harness, 'game-over-dialog').open).toBe(true);
      expect(textOf(harness, 'game-over-dialog')).toContain('Checkmate. The computer wins.');
      expect(dialog(harness, 'confirm-dialog').open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should not stack the game over dialog on the new game dialog when the computer ends the game', async () => {
    vi.useFakeTimers();
    try {
      const harness: Harness = setup(
        recordOf('b', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),
        new ReplyGateway('h5f7'),
      );
      click(harness, 'new-game');
      click(harness, 'confirm-yes');

      await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
      harness.fixture.detectChanges();

      expect(harness.store.position()?.outcome.kind).toBe('checkmate');
      expect(dialog(harness, 'new-game-dialog').open).toBe(true);
      expect(dialog(harness, 'game-over-dialog').open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should show the game over dialog when the new game dialog is cancelled after the game ended behind it', async () => {
    vi.useFakeTimers();
    try {
      const harness: Harness = setup(
        recordOf('b', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),
        new ReplyGateway('h5f7'),
      );
      click(harness, 'new-game');
      click(harness, 'confirm-yes');
      await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
      harness.fixture.detectChanges();

      click(harness, 'cancel');
      await vi.advanceTimersByTimeAsync(0);
      harness.fixture.detectChanges();

      expect(dialog(harness, 'new-game-dialog').open).toBe(false);
      expect(dialog(harness, 'game-over-dialog').open).toBe(true);
      expect(textOf(harness, 'game-over-dialog')).toContain('Checkmate. The computer wins.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should not show the game over dialog again when the new game dialog opened from it is cancelled', async () => {
    vi.useFakeTimers();
    try {
      const harness: Harness = setup(
        recordOf('b', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),
        new ReplyGateway('h5f7'),
      );
      await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
      harness.fixture.detectChanges();
      click(harness, 'game-over-new-game');

      click(harness, 'cancel');
      await vi.advanceTimersByTimeAsync(0);
      harness.fixture.detectChanges();

      expect(dialog(harness, 'game-over-dialog').open).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should not act on the old confirmation when the game ended while it was open', async () => {
    vi.useFakeTimers();
    try {
      const harness: Harness = setup(
        recordOf('b', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']),
        new ReplyGateway('h5f7'),
      );
      const startNewGame: Mock<(choice: Color | 'random', levelId: number) => void> = vi.spyOn(
        harness.store,
        'startNewGame',
      );
      click(harness, 'new-game');
      await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
      harness.fixture.detectChanges();

      click(harness, 'game-over-close');
      click(harness, 'confirm-yes');

      expect(dialog(harness, 'new-game-dialog').open).toBe(false);
      expect(startNewGame).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('should forget the pending action when the confirmation is closed with escape', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));
    const resign: Mock<() => void> = vi.spyOn(harness.store, 'resign');
    click(harness, 'resign');
    dialog(harness, 'confirm-dialog').close();

    click(harness, 'new-game');
    dialog(harness, 'confirm-dialog').close();
    click(harness, 'confirm-yes');

    expect(resign).not.toHaveBeenCalled();
    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
  });

  it('should explain the failure and offer to try again when the engine failed', async () => {
    const harness: Harness = setup(
      recordOf('b', []),
      new SilentGateway(new EngineError('engine did not start')),
    );
    await vi.waitFor((): void => expect(harness.store.engineError()).toBe(true));
    const retry: Mock<() => void> = vi
      .spyOn(harness.store, 'retryEngine')
      .mockImplementation((): void => undefined);
    harness.fixture.detectChanges();

    expect(textOf(harness, 'engine-error')).toContain('The chess engine did not respond.');
    expect(textOf(harness, 'engine-retry')).toBe('Try again');
    click(harness, 'engine-retry');

    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('should show no engine notice when the engine works', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    expect(element(harness, 'engine-error')).toBeNull();
  });

  it('should open the settings dialog when the settings button is clicked', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    click(harness, 'settings');

    expect(dialog(harness, 'settings-dialog').open).toBe(true);
  });

  it('should play the move sound when the player makes a quiet move', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    harness.store.playerMove(fromUci('g1f3'));
    harness.fixture.detectChanges();

    expect(harness.play.mock.calls).toEqual([['move']]);
  });

  it('should play the capture sound when the new move captures', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'd5']));

    harness.store.playerMove(fromUci('e4d5'));
    harness.fixture.detectChanges();

    expect(harness.play.mock.calls).toEqual([['capture']]);
  });

  it('should play the check sound when the new move gives check', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'f6']));

    harness.store.playerMove(fromUci('d1h5'));
    harness.fixture.detectChanges();

    expect(harness.play.mock.calls).toEqual([['check']]);
  });

  it('should play only the game over sound when the new move is checkmate', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']));

    harness.store.playerMove(fromUci('h5f7'));
    harness.fixture.detectChanges();

    expect(harness.play.mock.calls).toEqual([['game-over']]);
  });

  it('should play the game over sound when the player resigns', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    harness.store.resign();
    harness.fixture.detectChanges();

    expect(harness.play.mock.calls).toEqual([['game-over']]);
  });

  it('should play no sound when a game is restored, taken back or started', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'e5']));

    harness.store.takeBack();
    harness.fixture.detectChanges();
    harness.store.startNewGame('w', 1);
    harness.fixture.detectChanges();

    expect(harness.play).not.toHaveBeenCalled();
  });

  it('should unlock the sound when the player moves on the board', () => {
    const harness: Harness = setup(recordOf('w', []));
    vi.spyOn(harness.store, 'playerMove').mockImplementation((): void => undefined);

    harness.fixture.debugElement
      .query(By.directive(Board))
      .triggerEventHandler('moved', fromUci('e2e4'));

    expect(harness.unlock).toHaveBeenCalled();
  });

  it('should put the computer strip on the computer side when the board is flipped without a game', () => {
    const harness: Harness = setup(null, new SilentGateway(), {
      soundOn: true,
      boardFlipped: true,
      lastLevelId: 1,
      lastColorChoice: 'w',
      debugMode: false,
    });

    expect(element(harness, 'board').parentElement?.classList).toContain('flipped');
  });

  it('should keep the computer strip on top when the board follows the player colour', () => {
    const harness: Harness = setup(recordOf('b', ['e4']));

    expect(element(harness, 'board').parentElement?.classList).not.toContain('flipped');
  });

  it('should show captured pieces as piece images rather than text glyphs when a piece was taken', () => {
    const harness: Harness = setup(recordOf('w', ['e4', 'd5', 'exd5']));

    const piece: HTMLElement = element(harness, 'player-strip').querySelector(
      '.piece',
    ) as HTMLElement;

    expect(piece.tagName.toLowerCase()).toBe('piece');
    expect(Array.from(piece.classList)).toEqual(expect.arrayContaining(['pawn', 'black']));
    expect(piece.textContent?.trim()).toBe('');
  });

  it('should show the debug tag only when debug mode is on', () => {
    const off: Harness = setup(recordOf('w', ['e4', 'e5']));
    const offTag: HTMLElement | null = element(off, 'debug-tag');
    TestBed.resetTestingModule();
    const on: Harness = setup(recordOf('w', ['e4', 'e5']), new SilentGateway(), DEBUG_SETTINGS);

    expect(offTag).toBeNull();
    expect(textOf(on, 'debug-tag')).toBe('DEBUG');
  });

  it('should enable editing on the board only when debug mode is on', () => {
    const off: Harness = setup(recordOf('w', ['e4', 'e5']));
    const offDebug: boolean = (
      off.fixture.debugElement.query(By.directive(Board)).componentInstance as Board
    ).debug();
    TestBed.resetTestingModule();
    const on: Harness = setup(recordOf('w', ['e4', 'e5']), new SilentGateway(), DEBUG_SETTINGS);

    expect(offDebug).toBe(false);
    expect(
      (on.fixture.debugElement.query(By.directive(Board)).componentInstance as Board).debug(),
    ).toBe(true);
  });

  it('should list every problem in the paused banner when the board is paused', () => {
    const harness: Harness = setup(
      editSquare(pausedRecord(), 'a2', { color: 'w', type: 'k' }),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );

    const items: string[] = Array.from(
      element(harness, 'paused-banner').querySelectorAll('li'),
    ).map((item: Element): string => (item.textContent ?? '').trim());

    expect(textOf(harness, 'paused-banner')).toContain('Board paused');
    expect(items).toEqual(['White has more than one king', 'Black has no king']);
  });

  it('should word each kind of problem in plain words when the board is paused', () => {
    expect(problemText({ kind: 'missing-king', color: 'b' })).toBe('Black has no king');
    expect(problemText({ kind: 'extra-kings', color: 'w' })).toBe('White has more than one king');
    expect(problemText({ kind: 'pawn-on-back-rank', color: 'b' })).toBe(
      'Black has a pawn on the back rank',
    );
    expect(problemText({ kind: 'opponent-in-check', color: 'b' })).toBe(
      "Black is in check but it is White's turn",
    );
    expect(problemText({ kind: 'opponent-in-check', color: 'w' })).toBe(
      "White is in check but it is Black's turn",
    );
  });

  it('should word too many pieces in plain words when the board is paused', () => {
    expect(problemText({ kind: 'too-many-pieces' })).toBe(
      'There are more than 32 pieces on the board',
    );
  });

  it('should word too many pawns and promoted pieces in plain words when the board is paused', () => {
    expect(problemText({ kind: 'too-many-pawns', color: 'w' })).toBe('White has more than 8 pawns');
    expect(problemText({ kind: 'too-many-pawns', color: 'b' })).toBe('Black has more than 8 pawns');
    expect(problemText({ kind: 'too-many-promoted', color: 'w' })).toBe(
      'White has more pieces than its missing pawns could have become',
    );
    expect(problemText({ kind: 'too-many-promoted', color: 'b' })).toBe(
      'Black has more pieces than its missing pawns could have become',
    );
  });

  it('should show no banner when the board is playable', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );

    expect(element(harness, 'paused-banner')).toBeNull();
  });

  it('should keep an empty live region while playable and fill it with the problems when the board pauses', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );
    const region: HTMLElement = element(harness, 'paused-status');
    const roleWhilePlayable: string | null = region.getAttribute('role');
    const textWhilePlayable: string = (region.textContent ?? '').trim();

    harness.store.editSquare('e8', null);
    harness.fixture.detectChanges();

    expect(roleWhilePlayable).toBe('status');
    expect(textWhilePlayable).toBe('');
    expect(element(harness, 'paused-status')).toBe(region);
    expect(region.querySelector('[data-testid="paused-banner"]')).not.toBeNull();
    expect(region.textContent).toContain('Black has no king');
  });

  it('should add the settings hint to the banner when debug mode is off', () => {
    const harness: Harness = setup(pausedRecord());

    expect(textOf(harness, 'paused-banner')).toContain(
      'Turn on debug mode in Settings to fix the board, or start a new game',
    );
  });

  it('should leave the settings hint out of the banner when debug mode is on', () => {
    const harness: Harness = setup(pausedRecord(), new SilentGateway(), DEBUG_SETTINGS);

    expect(textOf(harness, 'paused-banner')).not.toContain('Turn on debug mode');
  });

  it('should pass board edits to the store', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );
    const edit: Mock<(square: Square, piece: EditPiece) => void> = vi
      .spyOn(harness.store, 'editSquare')
      .mockImplementation((): void => undefined);

    harness.fixture.debugElement
      .query(By.directive(Board))
      .triggerEventHandler('edited', { square: 'e8', piece: null });

    expect(edit).toHaveBeenCalledWith('e8', null);
  });

  it('should show board paused on the player strip and lock the board when the board is paused', () => {
    const harness: Harness = setup(pausedRecord());

    expect(textOf(harness, 'player-strip')).toContain('You · board paused');
    expect(boardView(harness).paused).toBe(true);
    expect(boardView(harness).movableColor).toBeNull();
  });

  it('should show your move again and drop the banner when an edit fixes the board', () => {
    const harness: Harness = setup(pausedRecord(), new SilentGateway(), DEBUG_SETTINGS);

    harness.store.editSquare('e8', { color: 'b', type: 'k' });
    harness.fixture.detectChanges();

    expect(element(harness, 'paused-banner')).toBeNull();
    expect(textOf(harness, 'player-strip')).toContain('You · your move');
  });

  it('should not open the game over dialog when an edit pauses the board', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );

    harness.store.editSquare('e8', null);
    harness.fixture.detectChanges();

    expect(dialog(harness, 'game-over-dialog').open).toBe(false);
    expect(element(harness, 'paused-banner')).not.toBeNull();
  });

  it('should disable resign when the board is paused', () => {
    const harness: Harness = setup(pausedRecord());

    expect((element(harness, 'resign') as HTMLButtonElement).disabled).toBe(true);
  });

  it('should ask before leaving the game when new game is clicked on a paused board', () => {
    const harness: Harness = setup(pausedRecord());

    click(harness, 'new-game');

    expect(dialog(harness, 'confirm-dialog').open).toBe(true);
    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
  });

  it('should not open the new game dialog by itself when a paused game was stored', () => {
    const harness: Harness = setup(pausedRecord());

    expect(dialog(harness, 'new-game-dialog').open).toBe(false);
  });

  it('should play no sound when an edit changes the board', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );

    harness.store.editSquare('e2', { color: 'b', type: 'r' });
    harness.fixture.detectChanges();
    harness.store.editSquare('e8', null);
    harness.fixture.detectChanges();

    expect(harness.play).not.toHaveBeenCalled();
  });

  it('should list a position edited line in the move list when the board was edited', () => {
    const harness: Harness = setup(
      recordOf('w', ['e4', 'e5']),
      new SilentGateway(),
      DEBUG_SETTINGS,
    );

    harness.store.editSquare('a7', null);
    harness.fixture.detectChanges();

    expect(textOf(harness, 'move-edit')).toBe('position edited');
  });
});

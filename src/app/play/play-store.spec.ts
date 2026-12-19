import { TestBed } from '@angular/core/testing';
import type { Mock } from 'vitest';
import { EngineError, SearchCancelledError } from '../core/engine/uci-client';
import type { SearchRequest, SearchResult } from '../core/engine/uci-client';
import { editSquare } from '../core/game/edit';
import { START_FEN, allMoves, fromUci, positionOf } from '../core/game/game';
import type { GameRecord, MoveInput } from '../core/game/game';
import { loadGame, loadSettings, saveGame, saveSettings } from '../core/storage/storage';
import type { KeyValueStore, Settings } from '../core/storage/storage';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { EngineGateway } from '../engine/engine-gateway';
import { KEY_VALUE_STORE, MIN_REPLY_DELAY_MS, PlayStore, RANDOM } from './play-store';

class MemoryStore implements KeyValueStore {
  readonly items: Map<string, string> = new Map<string, string>();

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

class FullStore extends MemoryStore {
  override setItem(): void {
    throw new Error('quota exceeded');
  }
}

interface PendingSearch {
  readonly request: SearchRequest;
  readonly resolve: (result: SearchResult) => void;
  readonly reject: (error: Error) => void;
}

class FakeGateway implements EngineGateway {
  readonly searches: PendingSearch[] = [];
  readonly cancel: Mock<() => void> = vi.fn<() => void>();

  search(request: SearchRequest): Promise<SearchResult> {
    return new Promise<SearchResult>(
      (resolve: (result: SearchResult) => void, reject: (error: Error) => void): void => {
        this.searches.push({ request, resolve, reject });
      },
    );
  }

  answer(index: number, uci: string): void {
    this.searches[index].resolve({ bestMove: uci, candidates: [uci] });
  }

  fail(index: number, error: Error): void {
    this.searches[index].reject(error);
  }
}

const FOOLS_MATE_BEFORE_MATE: readonly string[] = ['f3', 'e5', 'g4'];
const E2E4: MoveInput = fromUci('e2e4');
const SECOND_BEST_ROLL: number = 0.99;

interface Fixture {
  readonly store: PlayStore;
  readonly gateway: FakeGateway;
  readonly storage: MemoryStore;
}

function setup(rolls: readonly number[] = [], storage: MemoryStore = new MemoryStore()): Fixture {
  const gateway: FakeGateway = new FakeGateway();
  const queue: number[] = [...rolls];
  TestBed.configureTestingModule({
    providers: [
      { provide: ENGINE_GATEWAY, useValue: gateway },
      { provide: KEY_VALUE_STORE, useValue: storage },
      { provide: RANDOM, useValue: (): number => queue.shift() ?? SECOND_BEST_ROLL },
    ],
  });
  return { store: TestBed.inject(PlayStore), gateway, storage };
}

interface SeededGame {
  readonly playerColor: GameRecord['playerColor'];
  readonly levelId: number;
  readonly sanMoves: readonly string[];
  readonly resigned: boolean;
}

function seedGame(storage: MemoryStore, game: SeededGame): void {
  const { sanMoves: moves, ...rest }: SeededGame = game;
  saveGame(storage, { ...rest, segments: [{ startFen: START_FEN, sanMoves: moves }] });
}

async function playFoolsMate(store: PlayStore, gateway: FakeGateway): Promise<void> {
  store.startNewGame('w', 1);
  store.playerMove(fromUci('f2f3'));
  gateway.answer(0, 'e7e5');
  await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
  store.playerMove(fromUci('g2g4'));
  gateway.answer(1, 'd8h4');
  await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);
}

function movesOf(record: GameRecord | null): readonly string[] | undefined {
  return record === null ? undefined : allMoves(record);
}

function sanMoves(store: PlayStore): readonly string[] | undefined {
  return movesOf(store.record());
}

describe('PlayStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should have no game when storage is empty', () => {
    const { store, gateway }: Fixture = setup();

    store.restore();

    expect(store.record()).toBeNull();
    expect(store.position()).toBeNull();
    expect(store.level()).toBeNull();
    expect(store.thinking()).toBe(false);
    expect(store.engineError()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it('should save the game when the player moves', () => {
    const { store, storage }: Fixture = setup();
    store.startNewGame('w', 1);

    store.playerMove(E2E4);

    expect(sanMoves(store)).toEqual(['e4']);
    expect(movesOf(loadGame(storage))).toEqual(['e4']);
  });

  it('should be thinking when the player has moved and the computer has not answered', () => {
    const { store }: Fixture = setup();
    store.startNewGame('w', 1);

    store.playerMove(E2E4);

    expect(store.thinking()).toBe(true);
  });

  it('should keep thinking when the engine answers at once and 500 ms have not passed', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS - 1);

    expect(sanMoves(store)).toEqual(['e4']);
    expect(store.thinking()).toBe(true);
  });

  it("should apply the computer's reply when the engine answers at once and 500 ms have passed", async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(sanMoves(store)).toEqual(['e4', 'e5']);
    expect(store.thinking()).toBe(false);
  });

  it('should keep the old position when the engine has not answered after 500 ms', async () => {
    const { store }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS + 200);

    expect(sanMoves(store)).toEqual(['e4']);
    expect(store.thinking()).toBe(true);
  });

  it('should apply the reply at once when the engine answers after 500 ms', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS + 200);
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(0);

    expect(sanMoves(store)).toEqual(['e4', 'e5']);
    expect(store.thinking()).toBe(false);
  });

  it('should save the reply when the computer has moved', async () => {
    const { store, gateway, storage }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(movesOf(loadGame(storage))).toEqual(['e4', 'e5']);
  });

  it('should let the computer move first when the player is black', () => {
    const { store, gateway }: Fixture = setup();

    store.startNewGame('b', 1);

    expect(store.thinking()).toBe(true);
    expect(gateway.searches).toHaveLength(1);
    expect(gateway.searches[0].request.fen).toBe(START_FEN);
  });

  it("should apply the computer's first move when the player is black and the engine answers", async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('b', 1);

    gateway.answer(0, 'e2e4');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(sanMoves(store)).toEqual(['e4']);
    expect(store.thinking()).toBe(false);
  });

  it('should choose white from the random source when the choice is random and the roll is under 0.5', () => {
    const { store, gateway }: Fixture = setup([0.49]);

    store.startNewGame('random', 1);

    expect(store.record()?.playerColor).toBe('w');
    expect(gateway.searches).toHaveLength(0);
  });

  it('should choose black from the random source when the choice is random and the roll is 0.5 or more', () => {
    const { store, gateway }: Fixture = setup([0.5]);

    store.startNewGame('random', 1);

    expect(store.record()?.playerColor).toBe('b');
    expect(gateway.searches).toHaveLength(1);
  });

  it('should move for the computer when a restored game has the computer to move', () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, { playerColor: 'b', levelId: 1, sanMoves: [], resigned: false });
    const { store, gateway }: Fixture = setup([], storage);

    store.restore();

    expect(store.thinking()).toBe(true);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should apply and save the engine move when a restored game had the computer to move', async () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, { playerColor: 'b', levelId: 1, sanMoves: [], resigned: false });
    const { store, gateway }: Fixture = setup([], storage);
    store.restore();

    gateway.answer(0, 'd2d4');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(sanMoves(store)).toEqual(['d4']);
    expect(movesOf(loadGame(storage))).toEqual(['d4']);
  });

  it('should not ask the engine when a restored game has the player to move', () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, { playerColor: 'w', levelId: 1, sanMoves: [], resigned: false });
    const { store, gateway }: Fixture = setup([], storage);

    store.restore();

    expect(sanMoves(store)).toEqual([]);
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it('should forget the game when a restored game is already over', () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, {
      playerColor: 'w',
      levelId: 1,
      sanMoves: [...FOOLS_MATE_BEFORE_MATE, 'Qh4#'],
      resigned: false,
    });
    const { store, gateway }: Fixture = setup([], storage);

    store.restore();

    expect(store.record()).toBeNull();
    expect(loadGame(storage)).toBeNull();
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it('should forget the game when a restored game was resigned', () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, { playerColor: 'w', levelId: 1, sanMoves: ['e4'], resigned: true });
    const { store }: Fixture = setup([], storage);

    store.restore();

    expect(store.record()).toBeNull();
    expect(loadGame(storage)).toBeNull();
  });

  it('should ignore an edit when debug mode is off', () => {
    const { store, storage }: Fixture = setup();
    store.startNewGame('w', 1);

    store.editSquare('e2', null);

    expect(store.record()?.segments).toEqual([{ startFen: START_FEN, sanMoves: [] }]);
    expect(loadGame(storage)?.segments).toHaveLength(1);
  });

  it('should keep searching when an edit changes nothing', () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.editSquare('e4', { color: 'w', type: 'p' });

    expect(gateway.cancel).not.toHaveBeenCalled();
    expect(store.thinking()).toBe(true);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should ignore an edit when there is no game', () => {
    const { store }: Fixture = setup();
    store.updateSettings({ debugMode: true });

    store.editSquare('e2', null);

    expect(store.record()).toBeNull();
  });

  it('should save the edit when debug mode is on', () => {
    const { store, storage }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);

    store.editSquare('e2', null);

    expect(positionOf(store.record() as GameRecord).fen).toBe(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1',
    );
    expect(loadGame(storage)).toEqual(store.record());
  });

  it("should discard the computer's late move when the board is edited while it thinks", async () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.editSquare('a7', null);
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS * 2);

    expect(gateway.cancel).toHaveBeenCalled();
    expect(store.record()?.segments.at(-1)?.sanMoves).toEqual([]);
    expect(gateway.searches).toHaveLength(2);
    expect(gateway.searches[1].request.fen).toBe(positionOf(store.record() as GameRecord).fen);
    expect(store.thinking()).toBe(true);
  });

  it('should not ask the engine when an edit puts more than 32 pieces on the board', () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.editSquare('e5', { color: 'w', type: 'q' });

    expect(store.position()?.outcome).toEqual({
      kind: 'paused',
      problems: [{ kind: 'too-many-promoted', color: 'w' }, { kind: 'too-many-pieces' }],
    });
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should not ask the engine when an edit adds a knight while all 8 pawns remain', () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);
    store.playerMove(E2E4);
    store.editSquare('d1', null);
    const searchesBefore: number = gateway.searches.length;

    store.editSquare('a3', { color: 'w', type: 'n' });

    expect(store.position()?.outcome).toEqual({
      kind: 'paused',
      problems: [{ kind: 'too-many-promoted', color: 'w' }],
    });
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(searchesBefore);
  });

  it("should start the computer's turn when an edit leaves it to move", () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.editSquare('e8', null);

    expect(store.position()?.outcome.kind).toBe('paused');
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(1);

    store.editSquare('e8', { color: 'b', type: 'k' });

    expect(store.position()?.outcome).toEqual({ kind: 'playing' });
    expect(store.thinking()).toBe(true);
    expect(gateway.searches).toHaveLength(2);
  });

  it('should continue the game when an edit undoes the end of a finished game', async () => {
    const { store, gateway }: Fixture = setup();
    store.updateSettings({ debugMode: true });
    await playFoolsMate(store, gateway);

    store.editSquare('h4', null);

    expect(store.position()?.outcome).toEqual({ kind: 'playing' });
    expect(store.thinking()).toBe(false);
  });

  it('should keep a paused game when restoring', () => {
    const storage: MemoryStore = new MemoryStore();
    const paused: GameRecord = editSquare(
      {
        playerColor: 'w',
        levelId: 1,
        segments: [{ startFen: START_FEN, sanMoves: ['e4'] }],
        resigned: false,
      },
      'e8',
      null,
    );
    saveGame(storage, paused);
    const { store, gateway }: Fixture = setup([], storage);

    store.restore();

    expect(store.record()).toEqual(paused);
    expect(store.position()?.outcome.kind).toBe('paused');
    expect(loadGame(storage)).toEqual(paused);
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it('should ignore a board move when the computer is thinking', () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.playerMove(fromUci('d2d4'));
    store.playerMove(fromUci('e7e5'));

    expect(sanMoves(store)).toEqual(['e4']);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should ignore a board move when the game is over', async () => {
    const { store, gateway }: Fixture = setup();
    await playFoolsMate(store, gateway);

    store.playerMove(fromUci('d2d4'));

    expect(sanMoves(store)).toEqual([...FOOLS_MATE_BEFORE_MATE, 'Qh4#']);
    expect(gateway.searches).toHaveLength(2);
  });

  it('should take back the mating pair when the game ended in checkmate during the session', async () => {
    const { store, gateway }: Fixture = setup();
    await playFoolsMate(store, gateway);

    store.takeBack();

    expect(sanMoves(store)).toEqual(['f3', 'e5']);
    expect(store.position()?.outcome.kind).toBe('playing');
  });

  it('should ignore a board move when there is no game', () => {
    const { store }: Fixture = setup();
    store.restore();

    store.playerMove(E2E4);

    expect(store.record()).toBeNull();
  });

  it('should ignore a board move when it is illegal', () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);

    store.playerMove(fromUci('e2e5'));

    expect(sanMoves(store)).toEqual([]);
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it("should ignore the engine's answer when the player takes back during thinking", async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.takeBack();
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS * 2);

    expect(gateway.cancel).toHaveBeenCalled();
    expect(sanMoves(store)).toEqual([]);
    expect(positionOf(store.record() as GameRecord).fen).toBe(START_FEN);
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should take back the player move and the reply when the computer has answered', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    store.takeBack();

    expect(sanMoves(store)).toEqual([]);
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(1);
  });

  it('should do nothing when taking back with nothing to take back during thinking', () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('b', 1);

    store.takeBack();

    expect(store.thinking()).toBe(true);
    expect(gateway.cancel).not.toHaveBeenCalled();
  });

  it('should discard the pending reply when a new game starts during thinking', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.startNewGame('w', 2);
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS * 2);

    expect(gateway.cancel).toHaveBeenCalled();
    expect(sanMoves(store)).toEqual([]);
    expect(store.record()?.levelId).toBe(2);
    expect(store.thinking()).toBe(false);
  });

  it('should cancel the search when the player resigns during thinking', async () => {
    const { store, gateway, storage }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.resign();
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS * 2);

    expect(gateway.cancel).toHaveBeenCalled();
    expect(sanMoves(store)).toEqual(['e4']);
    expect(store.position()?.outcome).toEqual({ kind: 'resigned', winner: 'b' });
    expect(store.thinking()).toBe(false);
    expect(loadGame(storage)?.resigned).toBe(true);
  });

  it('should not ask the engine when the player move ends the game', () => {
    const storage: MemoryStore = new MemoryStore();
    seedGame(storage, {
      playerColor: 'b',
      levelId: 1,
      sanMoves: [...FOOLS_MATE_BEFORE_MATE],
      resigned: false,
    });
    const { store, gateway }: Fixture = setup([], storage);
    store.restore();

    store.playerMove(fromUci('d8h4'));

    expect(store.position()?.outcome.kind).toBe('checkmate');
    expect(store.thinking()).toBe(false);
    expect(gateway.searches).toHaveLength(0);
  });

  it('should set engineError and stop thinking when the search fails', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    gateway.fail(0, new EngineError('worker crashed'));
    await vi.advanceTimersByTimeAsync(0);

    expect(store.engineError()).toBe(true);
    expect(store.thinking()).toBe(false);
    expect(sanMoves(store)).toEqual(['e4']);
  });

  it('should search again and clear the error when the engine is retried', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);
    gateway.fail(0, new EngineError('worker crashed'));
    await vi.advanceTimersByTimeAsync(0);

    store.retryEngine();

    expect(store.engineError()).toBe(false);
    expect(store.thinking()).toBe(true);
    expect(gateway.searches).toHaveLength(2);
  });

  it("should apply the computer's reply when the retried search answers", async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);
    gateway.fail(0, new EngineError('worker crashed'));
    await vi.advanceTimersByTimeAsync(0);
    store.retryEngine();

    gateway.answer(1, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(sanMoves(store)).toEqual(['e4', 'e5']);
    expect(store.thinking()).toBe(false);
  });

  it('should not search when the engine is retried without an error', () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);

    store.retryEngine();

    expect(gateway.searches).toHaveLength(0);
    expect(store.thinking()).toBe(false);
  });

  it('should set engineError when the engine answers with an illegal move', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    gateway.answer(0, 'e2e4');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(store.engineError()).toBe(true);
    expect(store.thinking()).toBe(false);
  });

  it('should not report an error when a search that was cancelled by the player fails late', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.takeBack();
    gateway.fail(0, new SearchCancelledError());
    await vi.advanceTimersByTimeAsync(0);

    expect(store.engineError()).toBe(false);
  });

  it('should ignore a late engine failure when the player took back', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);

    store.takeBack();
    gateway.fail(0, new EngineError('late failure'));
    await vi.advanceTimersByTimeAsync(0);

    expect(store.engineError()).toBe(false);
  });

  it('should clear the error when the player starts a new game after a failure', async () => {
    const { store, gateway }: Fixture = setup();
    store.startNewGame('w', 1);
    store.playerMove(E2E4);
    gateway.fail(0, new EngineError('worker crashed'));
    await vi.advanceTimersByTimeAsync(0);

    store.startNewGame('w', 1);

    expect(store.engineError()).toBe(false);
    expect(sanMoves(store)).toEqual([]);
  });

  it('should keep playing when saving fails', async () => {
    const { store, gateway }: Fixture = setup([], new FullStore());
    store.startNewGame('w', 1);

    store.playerMove(E2E4);
    gateway.answer(0, 'e7e5');
    await vi.advanceTimersByTimeAsync(MIN_REPLY_DELAY_MS);

    expect(sanMoves(store)).toEqual(['e4', 'e5']);
  });

  it("should use the player's colour as the orientation when the board is not flipped", () => {
    const { store }: Fixture = setup();

    store.startNewGame('b', 1);

    expect(store.orientation()).toBe('b');
  });

  it('should reverse the orientation when the board is flipped', () => {
    const { store }: Fixture = setup();
    store.startNewGame('b', 1);

    store.updateSettings({ boardFlipped: true });

    expect(store.orientation()).toBe('w');
  });

  it('should orient the board for white when there is no game', () => {
    const { store }: Fixture = setup();

    expect(store.orientation()).toBe('w');
  });

  it('should store the level and colour choice as the last used ones when a game starts', () => {
    const { store, storage }: Fixture = setup([0.1]);

    store.startNewGame('random', 3);

    expect(store.settings().lastLevelId).toBe(3);
    expect(store.settings().lastColorChoice).toBe('random');
    expect(loadSettings(storage).lastLevelId).toBe(3);
    expect(loadSettings(storage).lastColorChoice).toBe('random');
  });

  it('should save and expose the patch when settings are updated', () => {
    const { store, storage }: Fixture = setup();

    store.updateSettings({ soundOn: false });

    expect(store.settings().soundOn).toBe(false);
    expect(loadSettings(storage).soundOn).toBe(false);
  });

  it('should restore saved settings when the store starts', () => {
    const storage: MemoryStore = new MemoryStore();
    const saved: Settings = {
      soundOn: false,
      boardFlipped: true,
      lastLevelId: 4,
      lastColorChoice: 'b',
      debugMode: true,
    };
    saveSettings(storage, saved);

    const { store }: Fixture = setup([], storage);
    store.restore();

    expect(store.settings()).toEqual(saved);
  });

  it('should expose the level of the game when a game is running', () => {
    const { store }: Fixture = setup();

    store.startNewGame('w', 5);

    expect(store.level()?.id).toBe(5);
  });
});

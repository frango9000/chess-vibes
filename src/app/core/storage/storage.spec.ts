import { describe, expect, it } from 'vitest';
import { START_FEN } from '../game/game';
import type { GameRecord } from '../game/game';
import { positionProblems } from '../game/problems';
import {
  DEFAULT_SETTINGS,
  GAME_KEY,
  SETTINGS_KEY,
  loadGame,
  loadSettings,
  saveGame,
  saveSettings,
} from './storage';
import type { KeyValueStore, Settings } from './storage';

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

class FailingStore extends MemoryStore {
  override getItem(): string | null {
    throw new Error('storage unavailable');
  }

  override setItem(): void {
    throw new Error('quota exceeded');
  }

  override removeItem(): void {
    throw new Error('storage unavailable');
  }
}

class ReadFailingStore extends MemoryStore {
  removeCalls: number = 0;

  override getItem(): string | null {
    throw new Error('storage unavailable');
  }

  override removeItem(key: string): void {
    this.removeCalls += 1;
    super.removeItem(key);
  }
}

class WriteFailingStore extends MemoryStore {
  override setItem(): void {
    throw new Error('quota exceeded');
  }
}

class RemoveFailingStore extends MemoryStore {
  override removeItem(): void {
    throw new Error('storage unavailable');
  }
}

function entry(data: unknown, version: unknown = 1): string {
  return JSON.stringify({ version, data });
}

const GAME: GameRecord = {
  playerColor: 'b',
  levelId: 3,
  segments: [{ startFen: START_FEN, sanMoves: ['e4', 'e5', 'Nf3'] }],
  resigned: false,
};

const EDITED_GAME: GameRecord = {
  playerColor: 'w',
  levelId: 2,
  segments: [
    { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
    { startFen: 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', sanMoves: ['Nf3'] },
  ],
  resigned: false,
};

const PAUSED_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQ1BNR w kq - 0 1';
const OVER_PROMOTED_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/3N4/PPPPPPPP/RN1QKBNR w KQkq - 0 1';
const CROWDED_FEN: string = 'rnbqkbnr/pppppppp/8/8/4Q3/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PAUSED_GAME: GameRecord = {
  playerColor: 'w',
  levelId: 2,
  segments: [
    { startFen: START_FEN, sanMoves: ['e4', 'e5'] },
    { startFen: PAUSED_FEN, sanMoves: [] },
  ],
  resigned: false,
};

const OLD_GAME: Readonly<Record<string, unknown>> = {
  playerColor: 'b',
  levelId: 3,
  sanMoves: ['e4', 'e5', 'Nf3'],
  resigned: false,
};

const SETTINGS: Settings = {
  soundOn: false,
  boardFlipped: true,
  lastLevelId: 5,
  lastColorChoice: 'random',
  debugMode: true,
};

describe('settings storage', () => {
  it('should return the defaults when the store is empty', () => {
    const store: MemoryStore = new MemoryStore();

    const settings: Settings = loadSettings(store);

    expect(settings).toEqual({
      soundOn: true,
      boardFlipped: false,
      lastLevelId: 1,
      lastColorChoice: 'w',
      debugMode: false,
    });
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('should return saved settings when they were stored before', () => {
    const store: MemoryStore = new MemoryStore();

    const saved: boolean = saveSettings(store, SETTINGS);

    expect(saved).toBe(true);
    expect(loadSettings(store)).toEqual(SETTINGS);
  });

  it('should store the settings under the settings key with version 1', () => {
    const store: MemoryStore = new MemoryStore();

    saveSettings(store, SETTINGS);

    expect(SETTINGS_KEY).toBe('chess-vibes.settings');
    expect(JSON.parse(store.getItem(SETTINGS_KEY) ?? '')).toEqual({ version: 1, data: SETTINGS });
  });

  it('should return a new object when loading defaults', () => {
    const store: MemoryStore = new MemoryStore();

    const settings: Settings = loadSettings(store);

    expect(settings).not.toBe(DEFAULT_SETTINGS);
  });

  it.each<[string, string]>([
    ['the JSON is malformed', '{not json'],
    ['the value is not an object', '42'],
    ['the value is null', 'null'],
    ['the version is not 1', entry(SETTINGS, 2)],
    ['the version is missing', JSON.stringify({ data: SETTINGS })],
    ['the data is missing', JSON.stringify({ version: 1 })],
    ['the data is not an object', entry('settings')],
    ['soundOn has the wrong type', entry({ ...SETTINGS, soundOn: 'yes' })],
    ['boardFlipped has the wrong type', entry({ ...SETTINGS, boardFlipped: 1 })],
    ['lastLevelId has the wrong type', entry({ ...SETTINGS, lastLevelId: '3' })],
    ['lastLevelId is below 1', entry({ ...SETTINGS, lastLevelId: 0 })],
    ['lastLevelId is above 8', entry({ ...SETTINGS, lastLevelId: 9 })],
    ['lastLevelId is not an integer', entry({ ...SETTINGS, lastLevelId: 2.5 })],
    ['lastColorChoice is unknown', entry({ ...SETTINGS, lastColorChoice: 'x' })],
    ['a field is missing', entry({ soundOn: true, boardFlipped: false, lastLevelId: 1 })],
    ['debugMode has the wrong type', entry({ ...SETTINGS, debugMode: 'on' })],
  ])('should return the defaults when %s', (_reason: string, raw: string) => {
    const store: MemoryStore = new MemoryStore();
    store.setItem(SETTINGS_KEY, raw);

    const settings: Settings = loadSettings(store);

    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('should reject saved settings when debugMode is null', () => {
    const store: MemoryStore = new MemoryStore();
    store.setItem(SETTINGS_KEY, entry({ ...SETTINGS, debugMode: null }));

    const settings: Settings = loadSettings(store);

    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('should load old settings with debug mode off when debugMode is missing', () => {
    const store: MemoryStore = new MemoryStore();
    const old: Omit<Settings, 'debugMode'> = {
      soundOn: SETTINGS.soundOn,
      boardFlipped: SETTINGS.boardFlipped,
      lastLevelId: SETTINGS.lastLevelId,
      lastColorChoice: SETTINGS.lastColorChoice,
    };
    store.setItem(SETTINGS_KEY, entry(old));

    const settings: Settings = loadSettings(store);

    expect(settings).toEqual({ ...SETTINGS, debugMode: false });
  });

  it('should return the defaults when reading the store throws', () => {
    const settings: Settings = loadSettings(new FailingStore());

    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('should drop unknown extra fields when loading settings', () => {
    const store: MemoryStore = new MemoryStore();
    store.setItem(SETTINGS_KEY, entry({ ...SETTINGS, extra: 'x' }));

    const settings: Settings = loadSettings(store);

    expect(settings).toEqual(SETTINGS);
  });

  it('should return false and not throw when the store rejects a write', () => {
    const saved: boolean = saveSettings(new WriteFailingStore(), SETTINGS);

    expect(saved).toBe(false);
  });
});

describe('game storage', () => {
  it('should return null when the store is empty', () => {
    const store: MemoryStore = new MemoryStore();

    const game: GameRecord | null = loadGame(store);

    expect(game).toBeNull();
  });

  it('should return the saved game when it was stored before', () => {
    const store: MemoryStore = new MemoryStore();

    const saved: boolean = saveGame(store, GAME);

    expect(saved).toBe(true);
    expect(loadGame(store)).toEqual(GAME);
  });

  it('should store the game under the game key with version 1', () => {
    const store: MemoryStore = new MemoryStore();

    saveGame(store, GAME);

    expect(GAME_KEY).toBe('chess-vibes.game');
    expect(JSON.parse(store.getItem(GAME_KEY) ?? '')).toEqual({ version: 1, data: GAME });
  });

  it('should return a resigned game when it was saved as resigned', () => {
    const store: MemoryStore = new MemoryStore();
    const resigned: GameRecord = { ...GAME, resigned: true };
    saveGame(store, resigned);

    const game: GameRecord | null = loadGame(store);

    expect(game).toEqual(resigned);
  });

  it('should return a new object when loading a game', () => {
    const store: MemoryStore = new MemoryStore();
    saveGame(store, GAME);

    const game: GameRecord | null = loadGame(store);

    expect(game).not.toBe(GAME);
    expect(game?.segments).not.toBe(GAME.segments);
    expect(game?.segments[0]?.sanMoves).not.toBe(GAME.segments[0]?.sanMoves);
  });

  it('should load an old saved game as one segment when it has sanMoves', () => {
    const store: MemoryStore = new MemoryStore();
    store.setItem(
      GAME_KEY,
      entry({ playerColor: 'b', levelId: 3, sanMoves: ['e4', 'e5', 'Nf3'], resigned: false }),
    );

    const game: GameRecord | null = loadGame(store);

    expect(game).toEqual(GAME);
  });

  it('should save and load a segmented game when it has an edit', () => {
    const store: MemoryStore = new MemoryStore();

    saveGame(store, EDITED_GAME);

    expect(JSON.parse(store.getItem(GAME_KEY) ?? '').data.segments).toHaveLength(2);
    expect(loadGame(store)).toEqual(EDITED_GAME);
  });

  it('should load a paused game when its last segment has no moves', () => {
    const store: MemoryStore = new MemoryStore();
    saveGame(store, PAUSED_GAME);

    const game: GameRecord | null = loadGame(store);

    expect(game).toEqual(PAUSED_GAME);
  });

  it('should load an over-promoted board as paused when its last segment has no moves', () => {
    const store: MemoryStore = new MemoryStore();
    const overPromoted: GameRecord = {
      playerColor: 'w',
      levelId: 2,
      segments: [{ startFen: OVER_PROMOTED_FEN, sanMoves: [] }],
      resigned: false,
    };
    store.setItem(GAME_KEY, entry(overPromoted));

    const game: GameRecord | null = loadGame(store);

    expect(game).toEqual(overPromoted);
    expect(positionProblems(game?.segments.at(-1)?.startFen ?? '')).toContainEqual({
      kind: 'too-many-promoted',
      color: 'w',
    });
  });

  it.each<[string, string]>([
    ['the JSON is malformed', '{not json'],
    ['the value is not an object', '[]'],
    ['the version is not 1', entry(GAME, 2)],
    ['the data is not an object', entry(null)],
    ['the data is missing', JSON.stringify({ version: 1 })],
    ['playerColor is not w or b', entry({ ...GAME, playerColor: 'x' })],
    ['playerColor has the wrong type', entry({ ...GAME, playerColor: 1 })],
    ['levelId is below 1', entry({ ...GAME, levelId: 0 })],
    ['levelId is above 8', entry({ ...GAME, levelId: 9 })],
    ['levelId has the wrong type', entry({ ...GAME, levelId: '3' })],
    ['sanMoves is not an array', entry({ ...OLD_GAME, sanMoves: 'e4 e5' })],
    ['sanMoves holds a non-string', entry({ ...OLD_GAME, sanMoves: ['e4', 5] })],
    ['the old move list does not replay', entry({ ...OLD_GAME, sanMoves: ['e4', 'Qh7'] })],
    ['segments is not an array', entry({ ...GAME, segments: 'e4 e5' })],
    ['segments is empty', entry({ ...GAME, segments: [] })],
    ['a segment is not an object', entry({ ...GAME, segments: ['e4'] })],
    ['a segment has no startFen', entry({ ...GAME, segments: [{ sanMoves: [] }] })],
    [
      'a segment has a non-string move',
      entry({ ...GAME, segments: [{ startFen: START_FEN, sanMoves: [5] }] }),
    ],
    [
      'a segment start is not a position',
      entry({ ...GAME, segments: [{ startFen: 'nope', sanMoves: [] }] }),
    ],
    [
      'a paused segment has moves',
      entry({ ...GAME, segments: [{ startFen: PAUSED_FEN, sanMoves: ['e4'] }] }),
    ],
    [
      'a segment before the last has problems',
      entry({
        ...GAME,
        segments: [
          { startFen: PAUSED_FEN, sanMoves: [] },
          { startFen: START_FEN, sanMoves: [] },
        ],
      }),
    ],
    [
      'a segment before the last has more than 32 pieces',
      entry({
        ...GAME,
        segments: [
          { startFen: CROWDED_FEN, sanMoves: [] },
          { startFen: START_FEN, sanMoves: [] },
        ],
      }),
    ],
    [
      'a segment start is not well formed',
      entry({
        ...GAME,
        segments: [
          { startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', sanMoves: [] },
        ],
      }),
    ],
    [
      'a segment move list does not replay',
      entry({ ...GAME, segments: [{ startFen: START_FEN, sanMoves: ['Qh7'] }] }),
    ],
    [
      'neither segments nor sanMoves is present',
      entry({ playerColor: 'b', levelId: 3, resigned: false }),
    ],
    ['resigned has the wrong type', entry({ ...GAME, resigned: 'no' })],
    ['resigned is missing', entry({ playerColor: 'w', levelId: 1, segments: GAME.segments })],
  ])('should return null and remove the entry when %s', (_reason: string, raw: string) => {
    const store: MemoryStore = new MemoryStore();
    store.setItem(GAME_KEY, raw);

    const game: GameRecord | null = loadGame(store);

    expect(game).toBeNull();
    expect(store.getItem(GAME_KEY)).toBeNull();
  });

  it('should return null when removing the invalid entry throws', () => {
    const store: RemoveFailingStore = new RemoveFailingStore();
    store.setItem(GAME_KEY, '{not json');

    const game: GameRecord | null = loadGame(store);

    expect(game).toBeNull();
  });

  it('should return null and keep the entry when reading the store throws', () => {
    const store: ReadFailingStore = new ReadFailingStore();
    store.items.set(GAME_KEY, entry(GAME));

    const game: GameRecord | null = loadGame(store);

    expect(game).toBeNull();
    expect(store.removeCalls).toBe(0);
    expect(store.items.has(GAME_KEY)).toBe(true);
  });

  it('should remove the entry when the record is null', () => {
    const store: MemoryStore = new MemoryStore();
    saveGame(store, GAME);

    const saved: boolean = saveGame(store, null);

    expect(saved).toBe(true);
    expect(store.getItem(GAME_KEY)).toBeNull();
  });

  it('should return false and not throw when removing the entry fails', () => {
    const saved: boolean = saveGame(new RemoveFailingStore(), null);

    expect(saved).toBe(false);
  });

  it('should return false and not throw when the store rejects a write', () => {
    const saved: boolean = saveGame(new WriteFailingStore(), GAME);

    expect(saved).toBe(false);
  });
});

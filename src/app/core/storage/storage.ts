import type { Color } from 'chess.js';
import { LEVELS } from '../difficulty/levels';
import type { Level } from '../difficulty/levels';
import { positionOf } from '../game/game';
import type { GameRecord } from '../game/game';

export type ColorChoice = 'w' | 'b' | 'random';

export interface Settings {
  readonly soundOn: boolean;
  readonly boardFlipped: boolean;
  readonly lastLevelId: number;
  readonly lastColorChoice: ColorChoice;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  soundOn: true,
  boardFlipped: false,
  lastLevelId: 1,
  lastColorChoice: 'w',
});

export const SETTINGS_KEY: string = 'chess-vibes.settings';
export const GAME_KEY: string = 'chess-vibes.game';

const STORAGE_VERSION: number = 1;

type UnknownRecord = Readonly<Record<string, unknown>>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isKnownLevelId(value: unknown): value is number {
  return LEVELS.some((level: Level): boolean => level.id === value);
}

function isColor(value: unknown): value is Color {
  return value === 'w' || value === 'b';
}

function isColorChoice(value: unknown): value is ColorChoice {
  return value === 'random' || isColor(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown): boolean => typeof item === 'string');
}

function readEntryData(store: KeyValueStore, key: string): unknown {
  try {
    const raw: string | null = store.getItem(key);
    if (raw === null) {
      return undefined;
    }
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) && parsed['version'] === STORAGE_VERSION ? parsed['data'] : null;
  } catch {
    return null;
  }
}

function tryRemove(store: KeyValueStore, key: string): boolean {
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

function tryWrite(store: KeyValueStore, key: string, data: unknown): boolean {
  try {
    store.setItem(key, JSON.stringify({ version: STORAGE_VERSION, data }));
    return true;
  } catch {
    return false;
  }
}

function toSettings(data: unknown): Settings | null {
  if (!isRecord(data)) {
    return null;
  }
  const { soundOn, boardFlipped, lastLevelId, lastColorChoice } = data;
  if (
    typeof soundOn !== 'boolean' ||
    typeof boardFlipped !== 'boolean' ||
    !isKnownLevelId(lastLevelId) ||
    !isColorChoice(lastColorChoice)
  ) {
    return null;
  }
  return { soundOn, boardFlipped, lastLevelId, lastColorChoice };
}

function replays(record: GameRecord): boolean {
  try {
    positionOf(record);
    return true;
  } catch {
    return false;
  }
}

function toGameRecord(data: unknown): GameRecord | null {
  if (!isRecord(data)) {
    return null;
  }
  const { playerColor, levelId, sanMoves, resigned } = data;
  if (
    !isColor(playerColor) ||
    !isKnownLevelId(levelId) ||
    !isStringArray(sanMoves) ||
    typeof resigned !== 'boolean'
  ) {
    return null;
  }
  const record: GameRecord = { playerColor, levelId, sanMoves: [...sanMoves], resigned };
  return replays(record) ? record : null;
}

export function loadSettings(store: KeyValueStore): Settings {
  return toSettings(readEntryData(store, SETTINGS_KEY)) ?? { ...DEFAULT_SETTINGS };
}

export function saveSettings(store: KeyValueStore, settings: Settings): boolean {
  return tryWrite(store, SETTINGS_KEY, settings);
}

export function loadGame(store: KeyValueStore): GameRecord | null {
  const data: unknown = readEntryData(store, GAME_KEY);
  if (data === undefined) {
    return null;
  }
  const record: GameRecord | null = toGameRecord(data);
  if (record === null) {
    tryRemove(store, GAME_KEY);
  }
  return record;
}

export function saveGame(store: KeyValueStore, record: GameRecord | null): boolean {
  return record === null ? tryRemove(store, GAME_KEY) : tryWrite(store, GAME_KEY, record);
}

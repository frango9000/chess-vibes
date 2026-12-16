import type { Color } from 'chess.js';
import { LEVELS } from '../difficulty/levels';
import type { Level } from '../difficulty/levels';
import { START_FEN, positionOf } from '../game/game';
import type { GameRecord, Segment } from '../game/game';
import { isWellFormedFen, positionProblems } from '../game/problems';

export type ColorChoice = 'w' | 'b' | 'random';

export interface Settings {
  readonly soundOn: boolean;
  readonly boardFlipped: boolean;
  readonly lastLevelId: number;
  readonly lastColorChoice: ColorChoice;
  readonly debugMode: boolean;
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
  debugMode: false,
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

type Entry =
  | { readonly status: 'absent' | 'unreadable' | 'invalid' }
  | { readonly status: 'valid'; readonly data: unknown };

function readEntry(store: KeyValueStore, key: string): Entry {
  let raw: string | null;
  try {
    raw = store.getItem(key);
  } catch {
    return { status: 'unreadable' };
  }
  if (raw === null) {
    return { status: 'absent' };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) && parsed['version'] === STORAGE_VERSION
      ? { status: 'valid', data: parsed['data'] }
      : { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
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
  const debugMode: unknown =
    data['debugMode'] === undefined ? DEFAULT_SETTINGS.debugMode : data['debugMode'];
  if (
    typeof soundOn !== 'boolean' ||
    typeof boardFlipped !== 'boolean' ||
    !isKnownLevelId(lastLevelId) ||
    !isColorChoice(lastColorChoice) ||
    typeof debugMode !== 'boolean'
  ) {
    return null;
  }
  return { soundOn, boardFlipped, lastLevelId, lastColorChoice, debugMode };
}

function replays(record: GameRecord): boolean {
  try {
    positionOf(record);
    return true;
  } catch {
    return false;
  }
}

function toSegment(value: unknown): Segment | null {
  if (!isRecord(value)) {
    return null;
  }
  const { startFen, sanMoves } = value;
  return typeof startFen === 'string' && isWellFormedFen(startFen) && isStringArray(sanMoves)
    ? { startFen, sanMoves: [...sanMoves] }
    : null;
}

function toSegments(data: UnknownRecord): readonly Segment[] | null {
  const { segments, sanMoves } = data;
  if (segments === undefined) {
    return isStringArray(sanMoves) ? [{ startFen: START_FEN, sanMoves: [...sanMoves] }] : null;
  }
  if (!Array.isArray(segments) || segments.length === 0) {
    return null;
  }
  const parsed: readonly (Segment | null)[] = segments.map(toSegment);
  return parsed.every((segment: Segment | null): boolean => segment !== null)
    ? (parsed as readonly Segment[])
    : null;
}

function hasConsistentProblems(segments: readonly Segment[]): boolean {
  return segments.every((segment: Segment, index: number): boolean => {
    const isLast: boolean = index === segments.length - 1;
    const hasProblems: boolean = positionProblems(segment.startFen).length > 0;
    return !hasProblems || (isLast && segment.sanMoves.length === 0);
  });
}

function toGameRecord(data: unknown): GameRecord | null {
  if (!isRecord(data)) {
    return null;
  }
  const { playerColor, levelId, resigned } = data;
  const segments: readonly Segment[] | null = toSegments(data);
  if (
    !isColor(playerColor) ||
    !isKnownLevelId(levelId) ||
    segments === null ||
    !hasConsistentProblems(segments) ||
    typeof resigned !== 'boolean'
  ) {
    return null;
  }
  const record: GameRecord = { playerColor, levelId, segments, resigned };
  return replays(record) ? record : null;
}

export function loadSettings(store: KeyValueStore): Settings {
  const entry: Entry = readEntry(store, SETTINGS_KEY);
  const settings: Settings | null = entry.status === 'valid' ? toSettings(entry.data) : null;
  return settings ?? { ...DEFAULT_SETTINGS };
}

export function saveSettings(store: KeyValueStore, settings: Settings): boolean {
  return tryWrite(store, SETTINGS_KEY, settings);
}

export function loadGame(store: KeyValueStore): GameRecord | null {
  const entry: Entry = readEntry(store, GAME_KEY);
  if (entry.status === 'absent' || entry.status === 'unreadable') {
    return null;
  }
  const record: GameRecord | null = entry.status === 'valid' ? toGameRecord(entry.data) : null;
  if (record === null) {
    tryRemove(store, GAME_KEY);
  }
  return record;
}

export function saveGame(store: KeyValueStore, record: GameRecord | null): boolean {
  return record === null ? tryRemove(store, GAME_KEY) : tryWrite(store, GAME_KEY, record);
}

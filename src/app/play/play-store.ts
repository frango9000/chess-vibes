import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { Signal, WritableSignal } from '@angular/core';
import type { Color, Square } from 'chess.js';
import { chooseMove } from '../core/difficulty/choose-move';
import { levelById } from '../core/difficulty/levels';
import type { Level } from '../core/difficulty/levels';
import { SearchCancelledError } from '../core/engine/uci-client';
import { editSquare } from '../core/game/edit';
import type { EditPiece } from '../core/game/edit';
import {
  IllegalMoveError,
  isFinished,
  newGame,
  playMove,
  positionOf,
  resign,
  takeBack,
} from '../core/game/game';
import type { GameRecord, MoveInput, Position } from '../core/game/game';
import { loadGame, loadSettings, saveGame, saveSettings } from '../core/storage/storage';
import type { ColorChoice, KeyValueStore, Settings } from '../core/storage/storage';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { EngineGateway } from '../engine/engine-gateway';

export const MIN_REPLY_DELAY_MS: number = 500;

class InMemoryStore implements KeyValueStore {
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

function browserStorage(): KeyValueStore {
  try {
    return globalThis.localStorage;
  } catch {
    return new InMemoryStore();
  }
}

export const KEY_VALUE_STORE: InjectionToken<KeyValueStore> = new InjectionToken<KeyValueStore>(
  'KEY_VALUE_STORE',
  { providedIn: 'root', factory: browserStorage },
);

export const RANDOM: InjectionToken<() => number> = new InjectionToken<() => number>('RANDOM', {
  providedIn: 'root',
  factory: (): (() => number) => Math.random,
});

function wait(ms: number): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, ms);
  });
}

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

@Injectable({ providedIn: 'root' })
export class PlayStore {
  private readonly gateway: EngineGateway = inject(ENGINE_GATEWAY);
  private readonly storage: KeyValueStore = inject(KEY_VALUE_STORE);
  private readonly random: () => number = inject(RANDOM);

  private readonly recordState: WritableSignal<GameRecord | null> = signal<GameRecord | null>(null);
  private readonly settingsState: WritableSignal<Settings> = signal<Settings>(
    loadSettings(this.storage),
  );
  private readonly thinkingState: WritableSignal<boolean> = signal<boolean>(false);
  private readonly engineErrorState: WritableSignal<boolean> = signal<boolean>(false);
  private currentTurn: number = 0;

  readonly record: Signal<GameRecord | null> = this.recordState.asReadonly();
  readonly settings: Signal<Settings> = this.settingsState.asReadonly();
  readonly thinking: Signal<boolean> = this.thinkingState.asReadonly();
  readonly engineError: Signal<boolean> = this.engineErrorState.asReadonly();
  readonly position: Signal<Position | null> = computed((): Position | null => {
    const record: GameRecord | null = this.recordState();
    return record === null ? null : positionOf(record);
  });
  readonly level: Signal<Level | null> = computed((): Level | null => {
    const record: GameRecord | null = this.recordState();
    return record === null ? null : levelById(record.levelId);
  });
  readonly orientation: Signal<Color> = computed((): Color => {
    const playerColor: Color = this.recordState()?.playerColor ?? 'w';
    return this.settingsState().boardFlipped ? opposite(playerColor) : playerColor;
  });

  restore(): void {
    this.invalidateTurn();
    this.settingsState.set(loadSettings(this.storage));
    this.recordState.set(this.loadUnfinishedGame());
    this.startComputerTurn();
  }

  startNewGame(colorChoice: ColorChoice, levelId: number): void {
    levelById(levelId);
    this.invalidateTurn();
    const playerColor: Color = this.resolveColor(colorChoice);
    this.updateSettings({ lastLevelId: levelId, lastColorChoice: colorChoice });
    this.commit(newGame(playerColor, levelId));
    this.startComputerTurn();
  }

  playerMove(move: MoveInput): void {
    const record: GameRecord | null = this.recordState();
    const position: Position | null = this.position();
    if (
      record === null ||
      position === null ||
      this.thinkingState() ||
      position.outcome.kind !== 'playing' ||
      position.turn !== record.playerColor
    ) {
      return;
    }
    try {
      this.commit(playMove(record, move));
    } catch (error: unknown) {
      if (error instanceof IllegalMoveError) {
        return;
      }
      throw error;
    }
    this.startComputerTurn();
  }

  takeBack(): void {
    const record: GameRecord | null = this.recordState();
    if (record === null) {
      return;
    }
    const earlier: GameRecord = takeBack(record);
    if (earlier === record) {
      return;
    }
    this.invalidateTurn();
    this.commit(earlier);
  }

  editSquare(square: Square, piece: EditPiece): void {
    const record: GameRecord | null = this.recordState();
    if (record === null || !this.settingsState().debugMode) {
      return;
    }
    const edited: GameRecord = editSquare(record, square, piece);
    if (edited === record) {
      return;
    }
    this.invalidateTurn();
    this.commit(edited);
    this.startComputerTurn();
  }

  resign(): void {
    const position: Position | null = this.position();
    const record: GameRecord | null = this.recordState();
    if (record === null || position === null || position.outcome.kind !== 'playing') {
      return;
    }
    this.invalidateTurn();
    this.commit(resign(record));
  }

  retryEngine(): void {
    if (this.engineErrorState()) {
      this.startComputerTurn();
    }
  }

  updateSettings(patch: Partial<Settings>): void {
    const settings: Settings = { ...this.settingsState(), ...patch };
    this.settingsState.set(settings);
    saveSettings(this.storage, settings);
  }

  private loadUnfinishedGame(): GameRecord | null {
    const stored: GameRecord | null = loadGame(this.storage);
    if (stored === null || !isFinished(positionOf(stored).outcome)) {
      return stored;
    }
    saveGame(this.storage, null);
    return null;
  }

  private resolveColor(colorChoice: ColorChoice): Color {
    if (colorChoice === 'random') {
      return this.random() < 0.5 ? 'w' : 'b';
    }
    return colorChoice;
  }

  private commit(record: GameRecord): void {
    this.recordState.set(record);
    saveGame(this.storage, record);
  }

  private invalidateTurn(): void {
    this.currentTurn += 1;
    if (this.thinkingState()) {
      this.gateway.cancel();
    }
    this.thinkingState.set(false);
    this.engineErrorState.set(false);
  }

  private startComputerTurn(): void {
    const record: GameRecord | null = this.recordState();
    const position: Position | null = this.position();
    if (
      record === null ||
      position === null ||
      position.outcome.kind !== 'playing' ||
      position.turn === record.playerColor
    ) {
      return;
    }
    this.currentTurn += 1;
    this.thinkingState.set(true);
    this.engineErrorState.set(false);
    void this.playComputerMove(this.currentTurn, record, position);
  }

  private async playComputerMove(
    turn: number,
    record: GameRecord,
    position: Position,
  ): Promise<void> {
    try {
      const [move]: [MoveInput, void] = await Promise.all([
        chooseMove(levelById(record.levelId), position, this.gateway, this.random),
        wait(MIN_REPLY_DELAY_MS),
      ]);
      if (turn !== this.currentTurn) {
        return;
      }
      this.thinkingState.set(false);
      this.commit(playMove(record, move));
    } catch (error: unknown) {
      this.abandonTurn(turn, error);
    }
  }

  private abandonTurn(turn: number, error: unknown): void {
    if (turn !== this.currentTurn) {
      return;
    }
    this.thinkingState.set(false);
    if (!(error instanceof SearchCancelledError)) {
      this.engineErrorState.set(true);
    }
  }
}

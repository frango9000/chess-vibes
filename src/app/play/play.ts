import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import type { Signal } from '@angular/core';
import type { Color, PieceSymbol } from 'chess.js';
import { Board } from '../board/board';
import type { BoardView } from '../board/board-config';
import { LEVELS } from '../core/difficulty/levels';
import type { Level } from '../core/difficulty/levels';
import { takeBack } from '../core/game/game';
import type { GameRecord, MoveInput, Position } from '../core/game/game';
import type { Settings } from '../core/storage/storage';
import { Controls } from './controls';
import { MoveList } from './move-list';
import { PlayerStrip } from './player-strip';
import { PlayStore } from './play-store';

const START_FEN: string = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NO_MOVES: readonly string[] = [];
const NO_PIECES: readonly PieceSymbol[] = [];

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

@Component({
  selector: 'app-play',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Board, Controls, MoveList, PlayerStrip],
  templateUrl: './play.html',
  styleUrl: './play.css',
})
export class Play {
  protected readonly store: PlayStore = inject(PlayStore);

  protected readonly view: Signal<BoardView> = computed((): BoardView => {
    const position: Position | null = this.store.position();
    const record: GameRecord | null = this.store.record();
    const orientation: Color = this.store.orientation();
    const thinking: boolean = this.store.thinking();
    if (position === null || record === null) {
      return {
        fen: START_FEN,
        orientation,
        turn: 'w',
        movableColor: null,
        legalMoves: [],
        lastMove: null,
        inCheck: false,
      };
    }
    const movable: boolean =
      !thinking && position.outcome.kind === 'playing' && position.turn === record.playerColor;
    return {
      fen: position.fen,
      orientation,
      turn: position.turn,
      movableColor: movable ? record.playerColor : null,
      legalMoves: movable ? position.legalMoves : [],
      lastMove: position.lastMove,
      inCheck: position.inCheck,
    };
  });

  protected readonly moves: Signal<readonly string[]> = computed(
    (): readonly string[] => this.store.record()?.sanMoves ?? NO_MOVES,
  );

  protected readonly playing: Signal<boolean> = computed(
    (): boolean => this.store.position()?.outcome.kind === 'playing',
  );

  protected readonly canTakeBack: Signal<boolean> = computed((): boolean => {
    const record: GameRecord | null = this.store.record();
    return record !== null && !this.store.thinking() && takeBack(record) !== record;
  });

  protected readonly flipped: Signal<boolean> = computed((): boolean => {
    const record: GameRecord | null = this.store.record();
    return record !== null && this.store.orientation() !== record.playerColor;
  });

  protected readonly opponentLabel: Signal<string> = computed((): string => {
    const level: Level | null = this.store.level();
    if (level === null) {
      return 'Computer';
    }
    const name: string = `Computer · Level ${level.id} of ${LEVELS.length}`;
    return this.store.thinking() ? `${name} · thinking…` : name;
  });

  protected readonly playerLabel: Signal<string> = computed((): string => {
    const record: GameRecord | null = this.store.record();
    const position: Position | null = this.store.position();
    if (record === null || position === null) {
      return 'You';
    }
    if (position.outcome.kind !== 'playing') {
      return 'You · game over';
    }
    return position.turn === record.playerColor ? 'You · your move' : 'You · waiting';
  });

  protected readonly playerCaptured: Signal<readonly PieceSymbol[]> = computed(
    (): readonly PieceSymbol[] => this.capturedBy(false),
  );

  protected readonly opponentCaptured: Signal<readonly PieceSymbol[]> = computed(
    (): readonly PieceSymbol[] => this.capturedBy(true),
  );

  protected readonly playerColor: Signal<Color> = computed(
    (): Color => this.store.record()?.playerColor ?? 'w',
  );

  protected readonly opponentColor: Signal<Color> = computed((): Color =>
    opposite(this.playerColor()),
  );

  constructor() {
    this.store.restore();
  }

  protected onMove(move: MoveInput): void {
    this.store.playerMove(move);
  }

  protected onNewGame(): void {
    const settings: Settings = this.store.settings();
    this.store.startNewGame(settings.lastColorChoice, settings.lastLevelId);
  }

  private capturedBy(opponent: boolean): readonly PieceSymbol[] {
    const position: Position | null = this.store.position();
    if (position === null) {
      return NO_PIECES;
    }
    return position.capturedBy[opponent ? this.opponentColor() : this.playerColor()];
  }
}

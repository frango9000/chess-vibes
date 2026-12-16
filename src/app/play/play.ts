import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import type { Signal } from '@angular/core';
import type { Color, PieceSymbol } from 'chess.js';
import { Board } from '../board/board';
import type { BoardView, SquareEdit } from '../board/board-config';
import { LEVELS } from '../core/difficulty/levels';
import type { Level } from '../core/difficulty/levels';
import { START_FEN, isFinished, takeBack } from '../core/game/game';
import type { GameRecord, MoveInput, Outcome, Position, Segment } from '../core/game/game';
import { MAX_PAWNS, MAX_PIECES } from '../core/game/problems';
import type { PositionProblem } from '../core/game/problems';
import { ConfirmDialog } from './confirm-dialog';
import { Controls } from './controls';
import { GameOverDialog } from './game-over-dialog';
import { MoveList } from './move-list';
import { NewGameDialog } from './new-game-dialog';
import type { NewGameChoice } from './new-game-dialog';
import { gameEnded, soundForChange } from './play-events';
import type { Snapshot } from './play-events';
import { PlayStore } from './play-store';
import { PlayerStrip } from './player-strip';
import { SettingsDialog } from './settings-dialog';
import { SoundPlayer } from './sound';
import type { SoundKind } from './sound';

const NO_SEGMENTS: readonly Segment[] = [];
const NO_PROBLEMS: readonly string[] = [];
const NO_PIECES: readonly PieceSymbol[] = [];
const PLAYING: Outcome = { kind: 'playing' };

function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

function colorName(color: Color): string {
  return color === 'w' ? 'White' : 'Black';
}

export function problemText(problem: PositionProblem): string {
  switch (problem.kind) {
    case 'missing-king':
      return `${colorName(problem.color)} has no king`;
    case 'extra-kings':
      return `${colorName(problem.color)} has more than one king`;
    case 'pawn-on-back-rank':
      return `${colorName(problem.color)} has a pawn on the back rank`;
    case 'too-many-pawns':
      return `${colorName(problem.color)} has more than ${MAX_PAWNS} pawns`;
    case 'too-many-promoted':
      return `${colorName(problem.color)} has more pieces than its missing pawns could have become`;
    case 'opponent-in-check':
      return `${colorName(problem.color)} is in check but it is ${colorName(opposite(problem.color))}'s turn`;
    case 'too-many-pieces':
      return `There are more than ${MAX_PIECES} pieces on the board`;
  }
}

@Component({
  selector: 'app-play',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    Board,
    ConfirmDialog,
    Controls,
    GameOverDialog,
    MoveList,
    NewGameDialog,
    PlayerStrip,
    SettingsDialog,
  ],
  templateUrl: './play.html',
  styleUrl: './play.css',
})
export class Play {
  protected readonly store: PlayStore = inject(PlayStore);
  private readonly sound: SoundPlayer = inject(SoundPlayer);

  private readonly newGameDialog: Signal<NewGameDialog | undefined> = viewChild(NewGameDialog);
  private readonly settingsDialog: Signal<SettingsDialog | undefined> = viewChild(SettingsDialog);
  private readonly gameOverDialog: Signal<GameOverDialog | undefined> = viewChild(GameOverDialog);
  private readonly confirmDialog: Signal<ConfirmDialog | undefined> = viewChild(ConfirmDialog);
  private pendingConfirmation: (() => void) | null = null;
  private previous: Snapshot | null = null;
  private gameOverHeldBack: boolean = false;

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
        paused: false,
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
      paused: position.outcome.kind === 'paused',
    };
  });

  protected readonly segments: Signal<readonly Segment[]> = computed(
    (): readonly Segment[] => this.store.record()?.segments ?? NO_SEGMENTS,
  );

  protected readonly playing: Signal<boolean> = computed(
    (): boolean => this.store.position()?.outcome.kind === 'playing',
  );

  protected readonly unfinished: Signal<boolean> = computed((): boolean => {
    const position: Position | null = this.store.position();
    return position !== null && !isFinished(position.outcome);
  });

  protected readonly problems: Signal<readonly string[]> = computed((): readonly string[] => {
    const outcome: Outcome = this.outcome();
    return outcome.kind === 'paused' ? outcome.problems.map(problemText) : NO_PROBLEMS;
  });

  protected readonly canTakeBack: Signal<boolean> = computed((): boolean => {
    const record: GameRecord | null = this.store.record();
    return record !== null && !this.store.thinking() && takeBack(record) !== record;
  });

  protected readonly flipped: Signal<boolean> = computed(
    (): boolean => this.store.orientation() !== this.playerColor(),
  );

  protected readonly outcome: Signal<Outcome> = computed(
    (): Outcome => this.store.position()?.outcome ?? PLAYING,
  );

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
    if (position.outcome.kind === 'paused') {
      return 'You · board paused';
    }
    if (isFinished(position.outcome)) {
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
    afterNextRender((): void => {
      if (this.store.record() === null) {
        this.newGameDialog()?.open();
      }
    });
    effect((): void => this.react(this.snapshot()));
  }

  protected onMove(move: MoveInput): void {
    this.sound.unlock();
    this.store.playerMove(move);
  }

  protected onResign(): void {
    this.confirm('Resign this game?', (): void => this.store.resign());
  }

  protected onEdit(edit: SquareEdit): void {
    this.store.editSquare(edit.square, edit.piece);
  }

  protected onNewGame(): void {
    if (this.unfinished()) {
      this.confirm('Start a new game? The current game will be lost.', (): void =>
        this.openNewGameDialog(),
      );
      return;
    }
    this.openNewGameDialog();
  }

  protected onStart(choice: NewGameChoice): void {
    this.gameOverHeldBack = false;
    this.sound.unlock();
    this.store.startNewGame(choice.colorChoice, choice.levelId);
  }

  protected onConfirmed(): void {
    const action: (() => void) | null = this.pendingConfirmation;
    this.pendingConfirmation = null;
    action?.();
  }

  protected onNewGameDismissed(): void {
    if (this.gameOverHeldBack) {
      this.gameOverHeldBack = false;
      this.gameOverDialog()?.open();
    }
  }

  protected onConfirmDismissed(): void {
    this.pendingConfirmation = null;
  }

  protected openSettings(): void {
    this.settingsDialog()?.open();
  }

  protected openNewGameDialog(): void {
    this.newGameDialog()?.open();
  }

  private confirm(message: string, action: () => void): void {
    this.pendingConfirmation = action;
    this.confirmDialog()?.open(message);
  }

  private snapshot(): Snapshot | null {
    const record: GameRecord | null = this.store.record();
    const position: Position | null = this.store.position();
    return record === null || position === null ? null : { record, position };
  }

  private react(current: Snapshot | null): void {
    const previous: Snapshot | null = this.previous;
    this.previous = current;
    if (current === null) {
      return;
    }
    const kind: SoundKind | null = soundForChange(previous, current);
    untracked((): void => {
      if (kind !== null) {
        this.sound.play(kind);
      }
      if (gameEnded(previous, current)) {
        this.confirmDialog()?.close();
        this.pendingConfirmation = null;
        if (this.newGameDialog()?.isOpen() === true) {
          this.gameOverHeldBack = true;
        } else {
          this.gameOverDialog()?.open();
        }
      }
    });
  }

  private capturedBy(opponent: boolean): readonly PieceSymbol[] {
    const position: Position | null = this.store.position();
    if (position === null) {
      return NO_PIECES;
    }
    return position.capturedBy[opponent ? this.opponentColor() : this.playerColor()];
  }
}

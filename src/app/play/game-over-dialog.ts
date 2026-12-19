import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  viewChild,
} from '@angular/core';
import type { InputSignal, OutputEmitterRef, Signal } from '@angular/core';
import type { Color } from 'chess.js';
import type { DrawReason, Outcome } from '../core/game/game';
import { closeModal, openModal } from './dialog';

const DRAW_TEXT: Readonly<Record<DrawReason, string>> = {
  stalemate: 'Draw by stalemate.',
  'insufficient-material': 'Draw: not enough pieces left to checkmate.',
  'threefold-repetition': 'Draw by threefold repetition.',
  'fifty-moves': 'Draw by the fifty-move rule.',
};

export function outcomeText(outcome: Outcome, playerColor: Color): string {
  switch (outcome.kind) {
    case 'checkmate':
      return outcome.winner === playerColor
        ? 'Checkmate. You win.'
        : 'Checkmate. The computer wins.';
    case 'resigned':
      return 'You resigned.';
    case 'draw':
      return DRAW_TEXT[outcome.reason];
    case 'playing':
    case 'paused':
      return '';
  }
}

@Component({
  selector: 'app-game-over-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      class="dialog"
      data-testid="game-over-dialog"
      aria-labelledby="game-over-title"
      aria-describedby="game-over-message"
    >
      <h2 id="game-over-title" class="dialog__title">Game over</h2>
      <p id="game-over-message" class="dialog__text" data-testid="game-over-message">{{
        message()
      }}</p>
      <div class="dialog__actions">
        <button
          type="button"
          class="btn btn--primary"
          data-testid="game-over-new-game"
          data-initial-focus
          (click)="startNewGame()"
        >
          New game
        </button>
        <button type="button" class="btn" data-testid="game-over-close" (click)="close()">
          Close
        </button>
      </div>
    </dialog>
  `,
})
export class GameOverDialog {
  readonly outcome: InputSignal<Outcome> = input.required<Outcome>();
  readonly playerColor: InputSignal<Color> = input.required<Color>();
  readonly newGame: OutputEmitterRef<void> = output<void>();

  protected readonly message: Signal<string> = computed((): string =>
    outcomeText(this.outcome(), this.playerColor()),
  );

  private readonly dialog: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    openModal(this.dialog().nativeElement, '[data-initial-focus]');
  }

  protected startNewGame(): void {
    closeModal(this.dialog().nativeElement);
    this.newGame.emit();
  }

  protected close(): void {
    closeModal(this.dialog().nativeElement);
  }
}

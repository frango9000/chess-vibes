import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { InputSignal, OutputEmitterRef } from '@angular/core';

@Component({
  selector: 'app-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.5rem;
    }

    button {
      min-height: var(--controls-min-height, 2.75rem);
    }
  `,
  template: `
    <button
      type="button"
      class="btn"
      data-testid="take-back"
      [disabled]="!canTakeBack()"
      (click)="takeBack.emit()"
    >
      Take back
    </button>
    <button
      type="button"
      class="btn"
      data-testid="resign"
      [disabled]="!playing()"
      (click)="resign.emit()"
    >
      Resign
    </button>
    <button type="button" class="btn btn--primary" data-testid="new-game" (click)="newGame.emit()">
      New game
    </button>
  `,
})
export class Controls {
  readonly canTakeBack: InputSignal<boolean> = input<boolean>(false);
  readonly playing: InputSignal<boolean> = input<boolean>(false);

  readonly takeBack: OutputEmitterRef<void> = output<void>();
  readonly resign: OutputEmitterRef<void> = output<void>();
  readonly newGame: OutputEmitterRef<void> = output<void>();
}

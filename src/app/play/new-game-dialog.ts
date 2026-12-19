import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import type { InputSignal, OutputEmitterRef, Signal, WritableSignal } from '@angular/core';
import { LEVELS, levelById } from '../core/difficulty/levels';
import type { Level } from '../core/difficulty/levels';
import type { ColorChoice } from '../core/storage/storage';
import { closeModal, openModal } from './dialog';

export interface NewGameChoice {
  readonly colorChoice: ColorChoice;
  readonly levelId: number;
}

interface ColorOption {
  readonly value: ColorChoice;
  readonly label: string;
}

const STARTED: string = 'start';

const COLOR_OPTIONS: readonly ColorOption[] = [
  { value: 'w', label: 'White' },
  { value: 'b', label: 'Black' },
  { value: 'random', label: 'Random' },
];

@Component({
  selector: 'app-new-game-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialog
      class="dialog"
      data-testid="new-game-dialog"
      aria-labelledby="new-game-title"
      (close)="onClosed()"
    >
      <h2 id="new-game-title" class="dialog__title">New game</h2>

      <fieldset class="dialog__field">
        <legend class="dialog__label">Play as</legend>
        <div class="choices">
          @for (option of colorOptions; track option.value) {
            <label class="choice">
              <input
                type="radio"
                name="color"
                [value]="option.value"
                [checked]="colorChoice() === option.value"
                [attr.data-testid]="'color-' + option.value"
                (change)="colorChoice.set(option.value)"
              />
              {{ option.label }}
            </label>
          }
        </div>
      </fieldset>

      <div class="dialog__field">
        <label class="dialog__label" for="level-slider">Difficulty</label>
        <input
          id="level-slider"
          class="slider"
          type="range"
          min="1"
          step="1"
          data-testid="level-slider"
          [max]="levelCount"
          [value]="levelId()"
          [attr.aria-valuetext]="level().name"
          (input)="onLevelInput($event)"
        />
        <p class="level-name" data-testid="level-name">Level {{ level().id }} · {{ level().name }}</p>
        <p class="dialog__text" data-testid="level-description">{{ level().description }}</p>
      </div>

      <div class="dialog__actions">
        <button type="button" class="btn btn--primary" data-testid="start" (click)="start()">
          Start
        </button>
        <button type="button" class="btn" data-testid="cancel" (click)="cancel()">Cancel</button>
      </div>
    </dialog>
  `,
})
export class NewGameDialog {
  readonly lastColorChoice: InputSignal<ColorChoice> = input<ColorChoice>('w');
  readonly lastLevelId: InputSignal<number> = input<number>(1);
  readonly started: OutputEmitterRef<NewGameChoice> = output<NewGameChoice>();
  readonly dismissed: OutputEmitterRef<void> = output<void>();

  protected readonly colorOptions: readonly ColorOption[] = COLOR_OPTIONS;
  protected readonly levelCount: number = LEVELS.length;
  protected readonly colorChoice: WritableSignal<ColorChoice> = linkedSignal(
    (): ColorChoice => this.lastColorChoice(),
  );
  protected readonly levelId: WritableSignal<number> = linkedSignal(
    (): number => this.lastLevelId(),
  );
  protected readonly level: Signal<Level> = computed((): Level => levelById(this.levelId()));

  private readonly changeDetector: ChangeDetectorRef = inject(ChangeDetectorRef);
  private readonly dialog: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    this.colorChoice.set(this.lastColorChoice());
    this.levelId.set(this.lastLevelId());
    this.dialog().nativeElement.returnValue = '';
    this.changeDetector.detectChanges();
    openModal(this.dialog().nativeElement, 'input[type="radio"]:checked');
  }

  isOpen(): boolean {
    return this.dialog().nativeElement.open;
  }

  protected onLevelInput(event: Event): void {
    this.levelId.set(Number((event.target as HTMLInputElement).value));
  }

  protected start(): void {
    const choice: NewGameChoice = { colorChoice: this.colorChoice(), levelId: this.levelId() };
    closeModal(this.dialog().nativeElement, STARTED);
    this.started.emit(choice);
  }

  protected cancel(): void {
    closeModal(this.dialog().nativeElement);
  }

  protected onClosed(): void {
    if (this.dialog().nativeElement.returnValue !== STARTED) {
      this.dismissed.emit();
    }
  }
}

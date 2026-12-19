import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { InputSignal, Signal } from '@angular/core';

export type PieceColor = 'white' | 'black';

@Component({
  // eslint-disable-next-line @angular-eslint/component-selector -- chessground's piece sprites only match a <piece> element
  selector: 'piece',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  host: {
    role: 'img',
    style:
      'display: block; position: static; flex: none; width: var(--piece-image-size); ' +
      'height: var(--piece-image-size); z-index: auto; will-change: auto; pointer-events: none',
    '[attr.aria-label]': 'name()',
    '[class]': 'classes()',
  },
})
export class PieceImage {
  readonly name: InputSignal<string> = input.required<string>();
  readonly color: InputSignal<PieceColor> = input.required<PieceColor>();

  protected readonly classes: Signal<string> = computed(
    (): string => `piece ${this.name()} ${this.color()}`,
  );
}

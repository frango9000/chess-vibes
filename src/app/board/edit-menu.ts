import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
} from '@angular/core';
import type { InputSignal, OutputEmitterRef } from '@angular/core';
import type { Color, PieceSymbol, Square } from 'chess.js';
import type { EditPiece } from '../core/game/edit';
import { PieceImage } from '../play/piece-image';
import type { PieceColor } from '../play/piece-image';

interface PieceEntry {
  readonly piece: Exclude<EditPiece, null>;
  readonly testId: string;
  readonly label: string;
  readonly name: string;
  readonly color: PieceColor;
}

const COLORS: readonly Color[] = ['w', 'b'];
const TYPES: readonly PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const COLOR_NAMES: Readonly<Record<Color, PieceColor>> = { w: 'white', b: 'black' };
const TYPE_NAMES: Readonly<Record<PieceSymbol, string>> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

function capitalized(text: string): string {
  return `${text[0].toUpperCase()}${text.slice(1)}`;
}

const ENTRIES: readonly PieceEntry[] = COLORS.flatMap((color: Color): PieceEntry[] =>
  TYPES.map((type: PieceSymbol): PieceEntry => ({
    piece: { color, type },
    testId: `edit-${color}-${type}`,
    label: `${capitalized(COLOR_NAMES[color])} ${TYPE_NAMES[type]}`,
    name: TYPE_NAMES[type],
    color: COLOR_NAMES[color],
  })),
);

@Component({
  selector: 'app-edit-menu',
  imports: [PieceImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'data-testid': 'edit-menu',
    role: 'dialog',
    '[attr.aria-label]': '"Edit square " + square()',
    '(document:keydown.escape)': 'dismissed.emit()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
  },
  template: `
    <button type="button" class="edit-empty" data-testid="edit-empty" (click)="picked.emit(null)">
      Empty
    </button>
    <div class="edit-pieces cg-wrap">
      @for (entry of entries; track entry.testId) {
        <button
          type="button"
          [attr.data-testid]="entry.testId"
          [attr.aria-label]="entry.label"
          (click)="picked.emit(entry.piece)"
        >
          <piece [name]="entry.name" [color]="entry.color" />
        </button>
      }
    </div>
  `,
})
export class EditMenu {
  readonly square: InputSignal<Square> = input.required<Square>();
  readonly picked: OutputEmitterRef<EditPiece> = output<EditPiece>();
  readonly dismissed: OutputEmitterRef<void> = output<void>();

  protected readonly entries: readonly PieceEntry[] = ENTRIES;

  private readonly element: HTMLElement = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterNextRender((): void => {
      this.element.querySelector('button')?.focus();
    });
  }

  protected onDocumentPointerDown(event: PointerEvent): void {
    if (!(event.target instanceof Node) || !this.element.contains(event.target)) {
      this.dismissed.emit();
    }
  }
}

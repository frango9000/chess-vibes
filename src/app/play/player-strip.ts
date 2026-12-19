import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { InputSignal, Signal } from '@angular/core';
import type { Color, PieceSymbol } from 'chess.js';
import { PieceImage } from './piece-image';
import type { PieceColor } from './piece-image';

const PIECE_NAMES: Readonly<Record<PieceSymbol, string>> = {
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
  k: 'king',
};

const VALUE_ORDER: readonly PieceSymbol[] = ['q', 'r', 'b', 'n', 'p', 'k'];

function byValue(first: PieceSymbol, second: PieceSymbol): number {
  return VALUE_ORDER.indexOf(first) - VALUE_ORDER.indexOf(second);
}

@Component({
  selector: 'app-player-strip',
  imports: [PieceImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      min-width: 0;
      height: var(--strip-height);
      font-size: var(--strip-font-size, 0.6875rem);
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .captured {
      --piece-image-size: 1.25rem;
      display: flex;
      flex: 0 1 auto;
      align-items: center;
      min-width: 0;
      overflow: hidden;
    }

    .piece + .piece {
      margin-left: -0.25rem;
    }
  `,
  template: `
    <span class="label">{{ label() }}</span>
    <span class="captured cg-wrap" role="group" aria-label="Captured pieces">
      @for (name of pieces(); track $index) {
        <piece [name]="name" [color]="pieceColor()" />
      }
    </span>
  `,
})
export class PlayerStrip {
  readonly label: InputSignal<string> = input.required<string>();
  readonly captured: InputSignal<readonly PieceSymbol[]> = input<readonly PieceSymbol[]>([]);
  readonly capturedColor: InputSignal<Color> = input<Color>('b');

  protected readonly pieces: Signal<readonly string[]> = computed((): readonly string[] =>
    [...this.captured()].sort(byValue).map((symbol: PieceSymbol): string => PIECE_NAMES[symbol]),
  );

  protected readonly pieceColor: Signal<PieceColor> = computed((): PieceColor =>
    this.capturedColor() === 'w' ? 'white' : 'black',
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  computed,
  input,
} from '@angular/core';
import type { InputSignal, Signal } from '@angular/core';
import type { Color, PieceSymbol } from 'chess.js';

interface CapturedPiece {
  readonly name: string;
  readonly cssClass: string;
}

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
      display: flex;
      flex: 0 1 auto;
      align-items: center;
      min-width: 0;
      overflow: hidden;
    }

    .piece {
      position: static;
      flex: none;
      width: 1.25rem;
      height: 1.25rem;
      will-change: auto;
    }

    .piece + .piece {
      margin-left: -0.25rem;
    }
  `,
  schemas: [NO_ERRORS_SCHEMA],
  template: `
    <span class="label">{{ label() }}</span>
    <span class="captured cg-wrap" role="group" aria-label="Captured pieces">
      @for (piece of pieces(); track $index) {
        <piece class="piece" role="img" [class]="piece.cssClass" [attr.aria-label]="piece.name"></piece>
      }
    </span>
  `,
})
export class PlayerStrip {
  readonly label: InputSignal<string> = input.required<string>();
  readonly captured: InputSignal<readonly PieceSymbol[]> = input<readonly PieceSymbol[]>([]);
  readonly capturedColor: InputSignal<Color> = input<Color>('b');

  protected readonly pieces: Signal<readonly CapturedPiece[]> = computed(
    (): readonly CapturedPiece[] => {
      const color: string = this.capturedColor() === 'w' ? 'white' : 'black';
      return [...this.captured()].sort(byValue).map((symbol: PieceSymbol): CapturedPiece => ({
        name: PIECE_NAMES[symbol],
        cssClass: `${PIECE_NAMES[symbol]} ${color}`,
      }));
    },
  );
}

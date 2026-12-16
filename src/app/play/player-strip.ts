import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { InputSignal, Signal } from '@angular/core';
import type { Color, PieceSymbol } from 'chess.js';

interface CapturedPiece {
  readonly name: string;
  readonly glyph: string;
}

const PIECE_NAMES: Readonly<Record<PieceSymbol, string>> = {
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
  k: 'king',
};

const WHITE_GLYPHS: Readonly<Record<PieceSymbol, string>> = {
  k: '\u2654',
  q: '\u2655',
  r: '\u2656',
  b: '\u2657',
  n: '\u2658',
  p: '\u2659',
};

const BLACK_GLYPHS: Readonly<Record<PieceSymbol, string>> = {
  k: '\u265A',
  q: '\u265B',
  r: '\u265C',
  b: '\u265D',
  n: '\u265E',
  p: '\u265F',
};

const TEXT_PRESENTATION: string = '\uFE0E';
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
      min-width: 0;
      overflow: hidden;
      font-size: 1.25rem;
      line-height: 1;
      letter-spacing: 0;
      white-space: nowrap;
    }
  `,
  template: `
    <span class="label">{{ label() }}</span>
    <span class="captured" role="group" aria-label="Captured pieces">
      @for (piece of pieces(); track $index) {
        <span class="piece" role="img" [attr.aria-label]="piece.name">{{ piece.glyph }}</span>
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
      const glyphs: Readonly<Record<PieceSymbol, string>> =
        this.capturedColor() === 'w' ? WHITE_GLYPHS : BLACK_GLYPHS;
      return [...this.captured()].sort(byValue).map((symbol: PieceSymbol): CapturedPiece => ({
        name: PIECE_NAMES[symbol],
        glyph: glyphs[symbol] + TEXT_PRESENTATION,
      }));
    },
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  Injector,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { InputSignal, OutputEmitterRef, Signal, WritableSignal } from '@angular/core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { Key } from '@lichess-org/chessground/types';
import type { Square } from 'chess.js';
import type { MoveInput, PromotionPiece } from '../core/game/game';
import { promotionChoices, toChessgroundConfig } from './board-config';
import type { BoardView } from './board-config';

export type ChessgroundFactory = (element: HTMLElement, config?: Config) => Api;

export const CHESSGROUND: InjectionToken<ChessgroundFactory> =
  new InjectionToken<ChessgroundFactory>('CHESSGROUND', {
    providedIn: 'root',
    factory: (): ChessgroundFactory => Chessground,
  });

interface PendingPromotion {
  readonly from: Square;
  readonly to: Square;
  readonly choices: readonly PromotionPiece[];
}

const PIECE_LABELS: Readonly<Record<PromotionPiece, string>> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
};

const REDUCED_MOTION_QUERY: string = '(prefers-reduced-motion: reduce)';

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia(REDUCED_MOTION_QUERY).matches;
}

@Component({
  selector: 'app-board',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './board.css',
  template: `
    <div #host class="board-host"></div>
    @if (pending(); as promotion) {
      <div class="promotion-picker" role="dialog" aria-label="Choose a promotion piece">
        @for (piece of promotion.choices; track piece) {
          <button type="button" (click)="choose(piece)">{{ labelOf(piece) }}</button>
        }
        <button type="button" class="cancel" (click)="cancel()">Cancel</button>
      </div>
    }
  `,
})
export class Board {
  readonly view: InputSignal<BoardView> = input.required<BoardView>();
  readonly moved: OutputEmitterRef<MoveInput> = output<MoveInput>();

  protected readonly pending: WritableSignal<PendingPromotion | null> =
    signal<PendingPromotion | null>(null);

  private readonly host: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly factory: ChessgroundFactory = inject(CHESSGROUND);
  private readonly injector: Injector = inject(Injector);
  private readonly reducedMotion: boolean = prefersReducedMotion();
  private api: Api | null = null;

  constructor() {
    afterNextRender((): void => {
      this.api = this.factory(this.host().nativeElement, this.configFor(this.view()));
    });
    effect((): void => {
      const view: BoardView = this.view();
      this.pending.set(null);
      this.api?.set(this.configFor(view));
    });
    inject(DestroyRef).onDestroy((): void => {
      this.api?.destroy();
      this.api = null;
    });
  }

  protected labelOf(piece: PromotionPiece): string {
    return PIECE_LABELS[piece];
  }

  protected choose(piece: PromotionPiece): void {
    const promotion: PendingPromotion | null = this.pending();
    if (promotion === null) {
      return;
    }
    this.pending.set(null);
    this.moved.emit({ from: promotion.from, to: promotion.to, promotion: piece });
    this.resyncAfterRender();
  }

  protected cancel(): void {
    this.pending.set(null);
    this.resync();
  }

  private configFor(view: BoardView): Config {
    return toChessgroundConfig(
      view,
      (from: Key, to: Key): void => {
        this.handleUserMove(from as Square, to as Square);
      },
      this.reducedMotion,
    );
  }

  private handleUserMove(from: Square, to: Square): void {
    if (this.api === null) {
      return;
    }
    const view: BoardView = this.view();
    const isLegal: boolean = view.legalMoves.some(
      (move: MoveInput): boolean => move.from === from && move.to === to,
    );
    if (view.movableColor === null || !isLegal) {
      this.resync();
      return;
    }
    const choices: readonly PromotionPiece[] = promotionChoices(view.legalMoves, from, to);
    if (choices.length > 0) {
      this.pending.set({ from, to, choices });
      this.api.set({ movable: { color: undefined } });
      return;
    }
    this.moved.emit({ from, to });
    this.resyncAfterRender();
  }

  private resync(): void {
    this.api?.set(this.configFor(this.view()));
  }

  private resyncAfterRender(): void {
    afterNextRender((): void => this.resync(), { injector: this.injector });
  }
}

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
import { riskyDestinations } from '../core/game/hints';
import {
  NO_HINTS,
  hintsFor,
  promotionChoices,
  sameHints,
  squareAt,
  toChessgroundConfig,
  toHintClasses,
} from './board-config';
import type { BoardView, HintState } from './board-config';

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

type RiskyMap = ReadonlyMap<Square, readonly Square[]>;

const NO_RISKY: RiskyMap = new Map<Square, readonly Square[]>();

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
    <div
      #host
      class="board-host"
      (pointermove)="onPointerMove($event)"
      (pointerleave)="onPointerLeave()"
      (pointerup)="onPointerUp()"
    ></div>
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
  private hints: HintState = NO_HINTS;
  private held: Square | null = null;
  private risky: RiskyMap = NO_RISKY;
  private pointed: Square | null = null;

  constructor() {
    afterNextRender((): void => {
      this.api = this.factory(this.host().nativeElement, this.configFor(this.view()));
    });
    effect((): void => {
      const view: BoardView = this.view();
      this.pending.set(null);
      this.resetHints();
      this.api?.set({ ...this.configFor(view), selected: undefined });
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

  protected onPointerMove(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') {
      return;
    }
    const square: Square | null = this.squareUnder(event);
    if (square === this.pointed && this.liveHeld() === this.held) {
      return;
    }
    this.pointed = square;
    this.refreshHints();
  }

  protected onPointerLeave(): void {
    this.pointed = null;
    this.refreshHints();
  }

  protected onPointerUp(): void {
    setTimeout((): void => this.refreshHints());
  }

  private configFor(view: BoardView): Config {
    const config: Config = toChessgroundConfig(
      view,
      (from: Key, to: Key): void => {
        this.handleUserMove(from as Square, to as Square);
      },
      this.reducedMotion,
      (): void => this.refreshHints(),
    );
    return { ...config, highlight: { ...config.highlight, custom: toHintClasses(this.hints) } };
  }

  private squareUnder(event: PointerEvent): Square | null {
    const board: Element | null = this.host().nativeElement.querySelector('cg-board');
    if (board === null) {
      return null;
    }
    return squareAt(
      board.getBoundingClientRect(),
      this.view().orientation,
      event.clientX,
      event.clientY,
    );
  }

  private liveHeld(): Square | null {
    return (this.api?.state.selected as Square | undefined) ?? null;
  }

  private resetHints(): void {
    this.hints = NO_HINTS;
    this.held = null;
    this.risky = NO_RISKY;
    this.pointed = null;
  }

  private refreshHints(): void {
    if (this.api === null) {
      return;
    }
    const view: BoardView = this.view();
    const held: Square | null = this.liveHeld();
    if (held !== this.held) {
      this.held = held;
      this.risky = held === null ? NO_RISKY : riskyDestinations(view.fen, view.legalMoves, held);
    }
    const next: HintState = hintsFor(view.fen, this.held, this.risky, this.pointed);
    if (!sameHints(this.hints, next)) {
      this.hints = next;
      this.api.set({ highlight: { custom: toHintClasses(next) } });
    }
  }

  private handleUserMove(from: Square, to: Square): void {
    if (this.api === null) {
      return;
    }
    this.resetHints();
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
      this.api.set({
        movable: { color: undefined },
        highlight: { custom: toHintClasses(NO_HINTS) },
      });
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

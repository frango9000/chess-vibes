import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  Injector,
  afterNextRender,
  computed,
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
import type { EditPiece } from '../core/game/edit';
import type { MoveInput, PromotionPiece } from '../core/game/game';
import { riskyDestinations } from '../core/game/hints';
import {
  LONG_PRESS_MS,
  LONG_PRESS_SLOP_PX,
  NO_HINTS,
  hintsFor,
  menuAnchor,
  promotionChoices,
  sameHints,
  squareAt,
  toChessgroundConfig,
  toHintClasses,
} from './board-config';
import type { BoardView, HintState, MenuAnchor, SquareEdit } from './board-config';
import { EditMenu } from './edit-menu';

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

interface UserMove {
  readonly from: Square;
  readonly to: Square;
}

interface Press {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly square: Square;
  readonly opened: boolean;
}

type RiskyMap = ReadonlyMap<Square, readonly Square[]>;

const NO_RISKY: RiskyMap = new Map<Square, readonly Square[]>();

const REDUCED_MOTION_QUERY: string = '(prefers-reduced-motion: reduce)';

function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia(REDUCED_MOTION_QUERY).matches;
}

@Component({
  selector: 'app-board',
  imports: [EditMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './board.css',
  host: { '[class.debug]': 'debug()' },
  template: `
    <div
      #host
      class="board-host"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerleave)="onPointerLeave()"
      (pointerup)="onPointerUp()"
      (pointercancel)="endPress()"
      (contextmenu)="onContextMenu($event)"
    ></div>
    @if (menuSquare(); as square) {
      <app-edit-menu
        class="edit-menu"
        [square]="square"
        [style.left]="menuLeft()"
        [style.top.%]="menuTop()"
        [style.bottom.%]="menuBottom()"
        (picked)="onPicked(square, $event)"
        (dismissed)="closeMenu()"
      />
    }
    @if (pending(); as promotion) {
      <div
        class="promotion-picker"
        role="dialog"
        aria-label="Choose a promotion piece"
        (contextmenu)="onContextMenu($event)"
      >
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
  readonly debug: InputSignal<boolean> = input<boolean>(false);
  readonly edited: OutputEmitterRef<SquareEdit> = output<SquareEdit>();

  protected readonly pending: WritableSignal<PendingPromotion | null> =
    signal<PendingPromotion | null>(null);
  protected readonly menuSquare: WritableSignal<Square | null> = signal<Square | null>(null);

  private readonly anchor: Signal<MenuAnchor | null> = computed((): MenuAnchor | null => {
    const square: Square | null = this.menuSquare();
    return square === null ? null : menuAnchor(square, this.view().orientation);
  });
  protected readonly menuLeft: Signal<string | null> = computed((): string | null => {
    const anchor: MenuAnchor | null = this.anchor();
    return anchor === null
      ? null
      : `clamp(0%, calc(${anchor.x}% - var(--edit-menu-width) / 2), calc(100% - var(--edit-menu-width)))`;
  });
  protected readonly menuTop: Signal<number | null> = computed((): number | null => {
    const anchor: MenuAnchor | null = this.anchor();
    return anchor?.below === true ? anchor.y : null;
  });
  protected readonly menuBottom: Signal<number | null> = computed((): number | null => {
    const anchor: MenuAnchor | null = this.anchor();
    return anchor?.below === false ? anchor.y : null;
  });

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
  private press: Press | null = null;
  private pressTimer: ReturnType<typeof setTimeout> | null = null;
  private heldMove: UserMove | null = null;
  private shownFen: string | null = null;

  constructor() {
    afterNextRender((): void => {
      this.api = this.factory(this.host().nativeElement, this.configFor(this.view()));
    });
    effect((): void => {
      const view: BoardView = this.view();
      if (view.fen !== this.shownFen) {
        this.shownFen = view.fen;
        this.menuSquare.set(null);
      }
      this.pending.set(null);
      this.resetHints();
      this.api?.set({ ...this.configFor(view), selected: undefined });
    });
    effect((): void => {
      if (!this.debug()) {
        this.endPress();
        this.menuSquare.set(null);
      }
    });
    inject(DestroyRef).onDestroy((): void => {
      this.heldMove = null;
      this.endPress();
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

  protected onPointerDown(event: PointerEvent): void {
    this.endPress();
    if (!this.debug() || event.pointerType !== 'touch') {
      return;
    }
    const square: Square | null = this.squareUnder(event);
    if (square === null) {
      return;
    }
    this.press = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      square,
      opened: false,
    };
    this.pressTimer = setTimeout((): void => {
      this.pressTimer = null;
      this.openFromPress();
    }, LONG_PRESS_MS);
  }

  protected onContextMenu(event: MouseEvent): void {
    if (!this.debug()) {
      return;
    }
    event.preventDefault();
    if (this.press !== null) {
      this.openFromPress();
      return;
    }
    const square: Square | null = this.squareUnder(event);
    if (square !== null) {
      this.openMenu(square);
    }
  }

  protected endPress(): void {
    if (this.pressTimer !== null) {
      clearTimeout(this.pressTimer);
      this.pressTimer = null;
    }
    this.press = null;
    const held: UserMove | null = this.heldMove;
    this.heldMove = null;
    if (held !== null) {
      this.playUserMove(held.from, held.to);
    }
  }

  protected onPicked(square: Square, piece: EditPiece): void {
    this.menuSquare.set(null);
    this.edited.emit({ square, piece });
  }

  protected closeMenu(): void {
    this.menuSquare.set(null);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.movedTooFar(event)) {
      this.endPress();
    }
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
    this.endPress();
    this.pointed = null;
    this.refreshHints();
  }

  protected onPointerUp(): void {
    this.endPress();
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

  private movedTooFar(event: PointerEvent): boolean {
    return (
      this.press !== null &&
      event.pointerId === this.press.pointerId &&
      Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) > LONG_PRESS_SLOP_PX
    );
  }

  private openFromPress(): void {
    const press: Press | null = this.press;
    if (press === null || press.opened) {
      return;
    }
    if (this.pressTimer !== null) {
      clearTimeout(this.pressTimer);
      this.pressTimer = null;
    }
    this.press = { ...press, opened: true };
    this.heldMove = null;
    this.openMenu(press.square);
  }

  private openMenu(square: Square): void {
    this.pending.set(null);
    this.resetHints();
    this.api?.cancelMove();
    this.api?.set({ ...this.configFor(this.view()), selected: undefined });
    this.menuSquare.set(square);
  }

  private squareUnder(event: MouseEvent): Square | null {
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
    if (view.paused) {
      return;
    }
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
    if (this.debug() && this.press !== null && !this.press.opened) {
      this.heldMove = { from, to };
      return;
    }
    this.playUserMove(from, to);
  }

  private playUserMove(from: Square, to: Square): void {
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

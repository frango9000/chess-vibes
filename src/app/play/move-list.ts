import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  DestroyRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';
import type { InputSignal, Signal } from '@angular/core';

export interface MoveRow {
  readonly number: number;
  readonly white: string;
  readonly black: string | null;
}

export function toMoveRows(sanMoves: readonly string[]): readonly MoveRow[] {
  const rows: MoveRow[] = [];
  for (let ply: number = 0; ply < sanMoves.length; ply += 2) {
    rows.push({
      number: ply / 2 + 1,
      white: sanMoves[ply],
      black: sanMoves[ply + 1] ?? null,
    });
  }
  return rows;
}

@Component({
  selector: 'app-move-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      min-width: 0;
      min-height: 0;
    }

    .viewport {
      display: flex;
      align-items: flex-start;
      justify-content: var(--moves-justify, flex-end);
      height: 100%;
      overflow: var(--moves-overflow, hidden);
      background: var(--panel);
    }

    ol {
      display: flex;
      flex: none;
      flex-direction: var(--moves-direction, row);
      gap: 0.25rem 0.75rem;
      min-width: 100%;
      margin: 0;
      padding: 0.375rem 0.5rem;
      font-family: var(--font-moves);
      font-size: 0.9375rem;
      line-height: 1.5;
      list-style: none;
    }

    li {
      display: flex;
      flex: none;
      gap: 0.5rem;
    }

    .number {
      min-width: var(--moves-number-width, 0);
      color: var(--ink-soft);
    }

    .move {
      min-width: var(--moves-cell-width, 0);
      padding: 0 0.25rem;
      margin: 0 -0.25rem;
    }

    .latest {
      background: var(--accent);
      color: var(--on-accent);
    }

    .empty {
      margin-right: auto;
      color: var(--ink-soft);
    }
  `,
  template: `
    <div #viewport class="viewport">
      <ol role="list" aria-label="Moves">
        @for (row of rows(); track row.number) {
          <li>
            <span class="number">{{ row.number }}.</span>
            <span
              class="move"
              [class.latest]="isLatest(row.number * 2 - 2)"
              [attr.aria-current]="isLatest(row.number * 2 - 2) ? 'true' : null"
              >{{ row.white }}</span
            >
            @if (row.black !== null) {
              <span
                class="move"
                [class.latest]="isLatest(row.number * 2 - 1)"
                [attr.aria-current]="isLatest(row.number * 2 - 1) ? 'true' : null"
                >{{ row.black }}</span
              >
            }
          </li>
        } @empty {
          <li class="empty">No moves yet</li>
        }
      </ol>
    </div>
  `,
})
export class MoveList {
  readonly moves: InputSignal<readonly string[]> = input.required<readonly string[]>();

  protected readonly rows: Signal<readonly MoveRow[]> = computed((): readonly MoveRow[] =>
    toMoveRows(this.moves()),
  );

  private readonly viewport: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>('viewport');

  constructor() {
    const destroyRef: DestroyRef = inject(DestroyRef);
    afterRenderEffect((): void => {
      this.moves();
      this.scrollToEnd();
    });
    afterNextRender((): void => {
      if (typeof ResizeObserver !== 'function') {
        return;
      }
      const observer: ResizeObserver = new ResizeObserver((): void => this.scrollToEnd());
      const viewport: HTMLElement = this.viewport().nativeElement;
      observer.observe(viewport);
      Array.from(viewport.children).forEach((child: Element): void => observer.observe(child));
      destroyRef.onDestroy((): void => observer.disconnect());
    });
  }

  protected isLatest(ply: number): boolean {
    return ply === this.moves().length - 1;
  }

  private scrollToEnd(): void {
    const viewport: HTMLElement = this.viewport().nativeElement;
    viewport.scrollTop = viewport.scrollHeight;
  }
}

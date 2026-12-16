import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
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

    ol {
      display: flex;
      flex-direction: var(--moves-direction, row);
      gap: 0.25rem 0.75rem;
      height: 100%;
      margin: 0;
      padding: 0.375rem 0.5rem;
      overflow: var(--moves-overflow, hidden);
      background: var(--panel);
      font-family: var(--font-moves);
      font-size: 0.9375rem;
      line-height: 1.5;
      list-style: none;
    }

    ol.clipped {
      mask-image: var(--moves-mask, none);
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
      color: var(--ink-soft);
    }
  `,
  template: `
    <ol #list aria-label="Moves">
      @for (row of rows(); track row.number) {
        <li>
          <span class="number">{{ row.number }}.</span>
          <span class="move" [class.latest]="isLatest(row.number * 2 - 2)">{{ row.white }}</span>
          @if (row.black !== null) {
            <span class="move" [class.latest]="isLatest(row.number * 2 - 1)">{{ row.black }}</span>
          }
        </li>
      } @empty {
        <li class="empty">No moves yet</li>
      }
    </ol>
  `,
})
export class MoveList {
  readonly moves: InputSignal<readonly string[]> = input.required<readonly string[]>();

  protected readonly rows: Signal<readonly MoveRow[]> = computed((): readonly MoveRow[] =>
    toMoveRows(this.moves()),
  );

  private readonly list: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>('list');

  constructor() {
    afterRenderEffect((): void => {
      this.moves();
      const list: HTMLElement = this.list().nativeElement;
      list.scrollTop = list.scrollHeight;
      list.scrollLeft = list.scrollWidth;
      list.classList.toggle('clipped', list.scrollLeft > 0);
    });
  }

  protected isLatest(ply: number): boolean {
    return ply === this.moves().length - 1;
  }
}

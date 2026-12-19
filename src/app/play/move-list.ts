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
import { START_FEN } from '../core/game/game';
import type { Segment } from '../core/game/game';
import { turnOfFen } from '../core/game/placement';

export type MoveListEntry =
  | { readonly kind: 'edit' }
  | {
      readonly kind: 'row';
      readonly number: number;
      readonly white: string | null;
      readonly black: string | null;
    };

type MoveRow = Extract<MoveListEntry, { kind: 'row' }>;

interface Latest {
  readonly index: number;
  readonly side: 'white' | 'black';
}

const EDIT_ENTRY: MoveListEntry = { kind: 'edit' };

function fullMoveOf(fen: string): number {
  const fullMove: number = Number(fen.split(' ')[5]);
  return Number.isInteger(fullMove) && fullMove > 0 ? fullMove : 1;
}

function rowsOf(segment: Segment): readonly MoveRow[] {
  const blackFirst: boolean = turnOfFen(segment.startFen) === 'b' && segment.sanMoves.length > 0;
  const padded: readonly (string | null)[] = blackFirst
    ? [null, ...segment.sanMoves]
    : segment.sanMoves;
  const firstNumber: number = fullMoveOf(segment.startFen);
  const rows: MoveRow[] = [];
  for (let index: number = 0; index < padded.length; index += 2) {
    rows.push({
      kind: 'row',
      number: firstNumber + index / 2,
      white: padded[index],
      black: padded[index + 1] ?? null,
    });
  }
  return rows;
}

export function toMoveEntries(segments: readonly Segment[]): readonly MoveListEntry[] {
  return segments.flatMap((segment: Segment): readonly MoveListEntry[] => {
    const rows: readonly MoveListEntry[] = rowsOf(segment);
    return segment.startFen === START_FEN ? rows : [EDIT_ENTRY, ...rows];
  });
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

    .move,
    .gap {
      min-width: var(--moves-cell-width, 0);
      padding: 0 0.25rem;
      margin: 0 -0.25rem;
    }

    .gap {
      color: var(--ink-soft);
    }

    .edit {
      color: var(--ink-soft);
      font-style: italic;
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
        @for (entry of entries(); track $index) {
          @if (entry.kind === 'edit') {
            <li class="edit" data-testid="move-edit">position edited</li>
          } @else {
            <li>
              <span class="number">{{ entry.number }}.</span>
              @if (entry.white !== null) {
                <span
                  class="move"
                  [class.latest]="isLatest($index, 'white')"
                  [attr.aria-current]="isLatest($index, 'white') ? 'true' : null"
                  >{{ entry.white }}</span
                >
              } @else {
                <span class="gap">&hellip;</span>
              }
              @if (entry.black !== null) {
                <span
                  class="move"
                  [class.latest]="isLatest($index, 'black')"
                  [attr.aria-current]="isLatest($index, 'black') ? 'true' : null"
                  >{{ entry.black }}</span
                >
              }
            </li>
          }
        } @empty {
          <li class="empty">No moves yet</li>
        }
      </ol>
    </div>
  `,
})
export class MoveList {
  readonly segments: InputSignal<readonly Segment[]> = input.required<readonly Segment[]>();

  protected readonly entries: Signal<readonly MoveListEntry[]> = computed(
    (): readonly MoveListEntry[] => toMoveEntries(this.segments()),
  );

  private readonly latest: Signal<Latest | null> = computed((): Latest | null => {
    const entries: readonly MoveListEntry[] = this.entries();
    const index: number = entries.length - 1;
    const last: MoveListEntry | undefined = entries[index];
    if (last === undefined || last.kind === 'edit') {
      return null;
    }
    return { index, side: last.black === null ? 'white' : 'black' };
  });

  private readonly viewport: Signal<ElementRef<HTMLElement>> =
    viewChild.required<ElementRef<HTMLElement>>('viewport');

  constructor() {
    const destroyRef: DestroyRef = inject(DestroyRef);
    afterRenderEffect((): void => {
      this.entries();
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

  protected isLatest(index: number, side: 'white' | 'black'): boolean {
    const latest: Latest | null = this.latest();
    return latest !== null && latest.index === index && latest.side === side;
  }

  private scrollToEnd(): void {
    const viewport: HTMLElement = this.viewport().nativeElement;
    viewport.scrollTop = viewport.scrollHeight;
  }
}

import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { MoveList, toMoveRows } from './move-list';
import type { MoveRow } from './move-list';

function render(moves: readonly string[]): ComponentFixture<MoveList> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<MoveList> = TestBed.createComponent(MoveList);
  fixture.componentRef.setInput('moves', moves);
  fixture.detectChanges();
  return fixture;
}

function textsOf(fixture: ComponentFixture<MoveList>, selector: string): string[] {
  const elements: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll(selector));
  return elements.map((element: HTMLElement): string => element.textContent?.trim() ?? '');
}

describe('toMoveRows', () => {
  it('should pair white and black moves when the game has an odd number of plies', () => {
    const rows: readonly MoveRow[] = toMoveRows(['e4', 'e5', 'Nf3']);

    expect(rows).toEqual([
      { number: 1, white: 'e4', black: 'e5' },
      { number: 2, white: 'Nf3', black: null },
    ]);
  });

  it('should return no rows when no move was played', () => {
    expect(toMoveRows([])).toEqual([]);
  });
});

describe('MoveList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should render one row per move number when moves are given', () => {
    const fixture: ComponentFixture<MoveList> = render(['e4', 'e5', 'Nf3']);

    expect(textsOf(fixture, '.number')).toEqual(['1.', '2.']);
    expect(textsOf(fixture, '.move')).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('should expose the moves as a list and mark the latest move as current when rendered', () => {
    const fixture: ComponentFixture<MoveList> = render(['e4', 'e5', 'Nf3']);

    const current: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('[aria-current="true"]'),
    );

    expect(fixture.nativeElement.querySelector('ol').getAttribute('role')).toBe('list');
    expect(current.map((node: HTMLElement): string | null => node.textContent)).toEqual(['Nf3']);
  });

  it('should mark only the last move as latest when the last row is complete', () => {
    const fixture: ComponentFixture<MoveList> = render(['e4', 'e5']);

    expect(textsOf(fixture, '.latest')).toEqual(['e5']);
  });

  it('should mark white as latest when the last row has no black move yet', () => {
    const fixture: ComponentFixture<MoveList> = render(['e4', 'e5', 'Nf3']);

    expect(textsOf(fixture, '.latest')).toEqual(['Nf3']);
  });

  it('should mark no move as latest when the game has not started', () => {
    const fixture: ComponentFixture<MoveList> = render([]);

    expect(textsOf(fixture, '.latest')).toEqual([]);
  });

  it('should keep the latest move in view when the list grows', () => {
    const fixture: ComponentFixture<MoveList> = render(['e4']);
    const viewport: HTMLElement = fixture.nativeElement.querySelector('.viewport');
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 480 });

    fixture.componentRef.setInput('moves', ['e4', 'e5']);
    fixture.detectChanges();

    expect(viewport.scrollTop).toBe(480);
  });

  it('should keep the latest move in view when the list is resized', () => {
    const callbacks: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }

        observe(): void {
          return;
        }

        disconnect(): void {
          return;
        }
      },
    );
    const fixture: ComponentFixture<MoveList> = render(['e4', 'e5']);
    const viewport: HTMLElement = fixture.nativeElement.querySelector('.viewport');
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 640 });

    callbacks.forEach((callback: () => void): void => callback());

    expect(viewport.scrollTop).toBe(640);
  });
});

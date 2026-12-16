import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { START_FEN } from '../core/game/game';
import type { Segment } from '../core/game/game';
import { MoveList, toMoveEntries } from './move-list';
import type { MoveListEntry } from './move-list';

const EDITED_FEN: string = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/1PPP1PPP/RNBQKB1R b KQkq - 0 2';

function fromStart(moves: readonly string[]): readonly Segment[] {
  return [{ startFen: START_FEN, sanMoves: moves }];
}

function render(segments: readonly Segment[]): ComponentFixture<MoveList> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<MoveList> = TestBed.createComponent(MoveList);
  fixture.componentRef.setInput('segments', segments);
  fixture.detectChanges();
  return fixture;
}

function textsOf(fixture: ComponentFixture<MoveList>, selector: string): string[] {
  const elements: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll(selector));
  return elements.map((element: HTMLElement): string => element.textContent?.trim() ?? '');
}

describe('toMoveEntries', () => {
  it('should pair white and black moves when the game has an odd number of plies', () => {
    const entries: readonly MoveListEntry[] = toMoveEntries(fromStart(['e4', 'e5', 'Nf3']));

    expect(entries).toEqual([
      { kind: 'row', number: 1, white: 'e4', black: 'e5' },
      { kind: 'row', number: 2, white: 'Nf3', black: null },
    ]);
  });

  it('should return no entries when no move was played', () => {
    expect(toMoveEntries(fromStart([]))).toEqual([]);
  });

  it('should add an edit entry and continue the numbering when a segment starts from an edited position', () => {
    const entries: readonly MoveListEntry[] = toMoveEntries([
      { startFen: START_FEN, sanMoves: ['e4', 'e5', 'Nf3'] },
      { startFen: EDITED_FEN, sanMoves: ['Nc6', 'Bc4'] },
    ]);

    expect(entries).toEqual([
      { kind: 'row', number: 1, white: 'e4', black: 'e5' },
      { kind: 'row', number: 2, white: 'Nf3', black: null },
      { kind: 'edit' },
      { kind: 'row', number: 2, white: null, black: 'Nc6' },
      { kind: 'row', number: 3, white: 'Bc4', black: null },
    ]);
  });

  it('should end with an edit entry when the last segment has no moves yet', () => {
    const entries: readonly MoveListEntry[] = toMoveEntries([
      { startFen: START_FEN, sanMoves: ['e4'] },
      { startFen: EDITED_FEN, sanMoves: [] },
    ]);

    expect(entries).toEqual([
      { kind: 'row', number: 1, white: 'e4', black: null },
      { kind: 'edit' },
    ]);
  });

  it('should start with an edit entry when the first segment is not the standard position', () => {
    const entries: readonly MoveListEntry[] = toMoveEntries([
      { startFen: EDITED_FEN, sanMoves: [] },
    ]);

    expect(entries).toEqual([{ kind: 'edit' }]);
  });
});

describe('MoveList', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should render one row per move number when moves are given', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4', 'e5', 'Nf3']));

    expect(textsOf(fixture, '.number')).toEqual(['1.', '2.']);
    expect(textsOf(fixture, '.move')).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('should expose the moves as a list and mark the latest move as current when rendered', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4', 'e5', 'Nf3']));

    const current: HTMLElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('[aria-current="true"]'),
    );

    expect(fixture.nativeElement.querySelector('ol').getAttribute('role')).toBe('list');
    expect(current.map((node: HTMLElement): string | null => node.textContent)).toEqual(['Nf3']);
  });

  it('should mark only the last move as latest when the last row is complete', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4', 'e5']));

    expect(textsOf(fixture, '.latest')).toEqual(['e5']);
  });

  it('should mark white as latest when the last row has no black move yet', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4', 'e5', 'Nf3']));

    expect(textsOf(fixture, '.latest')).toEqual(['Nf3']);
  });

  it('should mark no move as latest when the game has not started', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart([]));

    expect(textsOf(fixture, '.latest')).toEqual([]);
  });

  it('should show an edit line that is not a move when a segment starts from an edited position', () => {
    const fixture: ComponentFixture<MoveList> = render([
      { startFen: START_FEN, sanMoves: ['e4', 'e5', 'Nf3'] },
      { startFen: EDITED_FEN, sanMoves: ['Nc6'] },
    ]);

    expect(textsOf(fixture, '[data-testid="move-edit"]')).toEqual(['position edited']);
    expect(textsOf(fixture, '.move')).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('should show an ellipsis for the white cell when a segment starts with black to move', () => {
    const fixture: ComponentFixture<MoveList> = render([
      { startFen: EDITED_FEN, sanMoves: ['Nc6'] },
    ]);

    expect(textsOf(fixture, '.number')).toEqual(['2.']);
    expect(textsOf(fixture, '.gap')).toEqual(['\u2026']);
    expect(textsOf(fixture, '.latest')).toEqual(['Nc6']);
  });

  it('should mark no move as latest when the list ends with an edit line', () => {
    const fixture: ComponentFixture<MoveList> = render([
      { startFen: START_FEN, sanMoves: ['e4'] },
      { startFen: EDITED_FEN, sanMoves: [] },
    ]);

    expect(textsOf(fixture, '.latest')).toEqual([]);
    expect(textsOf(fixture, '[data-testid="move-edit"]')).toEqual(['position edited']);
  });

  it('should keep the latest move in view when the list grows', () => {
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4']));
    const viewport: HTMLElement = fixture.nativeElement.querySelector('.viewport');
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 480 });

    fixture.componentRef.setInput('segments', fromStart(['e4', 'e5']));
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
    const fixture: ComponentFixture<MoveList> = render(fromStart(['e4', 'e5']));
    const viewport: HTMLElement = fixture.nativeElement.querySelector('.viewport');
    Object.defineProperty(viewport, 'scrollHeight', { configurable: true, value: 640 });

    callbacks.forEach((callback: () => void): void => callback());

    expect(viewport.scrollTop).toBe(640);
  });
});

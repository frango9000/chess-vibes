import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Square } from 'chess.js';
import type { EditPiece } from '../core/game/edit';
import { EditMenu } from './edit-menu';

interface Harness {
  readonly fixture: ComponentFixture<EditMenu>;
  readonly picks: EditPiece[];
  readonly dismissals: number[];
}

function setup(square: Square = 'e4'): Harness {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<EditMenu> = TestBed.createComponent(EditMenu);
  const picks: EditPiece[] = [];
  const dismissals: number[] = [];
  fixture.componentInstance.picked.subscribe((piece: EditPiece): void => {
    picks.push(piece);
  });
  fixture.componentInstance.dismissed.subscribe((): void => {
    dismissals.push(1);
  });
  document.body.appendChild(fixture.nativeElement);
  fixture.componentRef.setInput('square', square);
  fixture.detectChanges();
  return { fixture, picks, dismissals };
}

function button(fixture: ComponentFixture<EditMenu>, testId: string): HTMLButtonElement {
  const found: HTMLButtonElement | null = fixture.nativeElement.querySelector(
    `[data-testid="${testId}"]`,
  );
  if (found === null) {
    throw new Error(`No button ${testId}`);
  }
  return found;
}

describe('EditMenu', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should offer empty then the white and the black pieces in order when rendered', () => {
    const harness: Harness = setup();

    const entries: HTMLButtonElement[] = Array.from(
      harness.fixture.nativeElement.querySelectorAll('button'),
    );

    expect(
      entries.map((entry: HTMLButtonElement): string | null => entry.dataset['testid'] ?? null),
    ).toEqual([
      'edit-empty',
      'edit-w-k',
      'edit-w-q',
      'edit-w-r',
      'edit-w-b',
      'edit-w-n',
      'edit-w-p',
      'edit-b-k',
      'edit-b-q',
      'edit-b-r',
      'edit-b-b',
      'edit-b-n',
      'edit-b-p',
    ]);
    expect(entries[0].textContent?.trim()).toBe('Empty');
    expect(entries[1].getAttribute('aria-label')).toBe('White king');
    expect(entries[12].getAttribute('aria-label')).toBe('Black pawn');
  });

  it('should show a piece image on each piece entry when rendered', () => {
    const harness: Harness = setup();

    const image: HTMLElement | null = button(harness.fixture, 'edit-b-n').querySelector('piece');

    expect(Array.from(image?.classList ?? [])).toEqual(
      expect.arrayContaining(['piece', 'knight', 'black']),
    );
  });

  it('should name the square it edits when rendered', () => {
    const harness: Harness = setup('h8');

    const label: string | null = harness.fixture.nativeElement.getAttribute('aria-label');

    expect(label).toBe('Edit square h8');
    expect(harness.fixture.nativeElement.dataset['testid']).toBe('edit-menu');
  });

  it('should emit null when Empty is picked', () => {
    const harness: Harness = setup();

    button(harness.fixture, 'edit-empty').click();

    expect(harness.picks).toEqual([null]);
  });

  it('should emit the piece when a piece entry is picked', () => {
    const harness: Harness = setup();

    button(harness.fixture, 'edit-b-q').click();

    expect(harness.picks).toEqual([{ color: 'b', type: 'q' }]);
  });

  it('should emit dismissed when Escape is pressed', () => {
    const harness: Harness = setup();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(harness.dismissals).toHaveLength(1);
  });

  it('should emit dismissed when the pointer goes down outside the menu', () => {
    const harness: Harness = setup();

    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

    expect(harness.dismissals).toHaveLength(1);
  });

  it('should stay open when the pointer goes down inside the menu', () => {
    const harness: Harness = setup();

    button(harness.fixture, 'edit-w-p').dispatchEvent(
      new PointerEvent('pointerdown', { bubbles: true }),
    );

    expect(harness.dismissals).toHaveLength(0);
  });

  it('should focus the first entry when opened', async () => {
    const harness: Harness = setup();

    await harness.fixture.whenStable();

    expect(document.activeElement).toBe(button(harness.fixture, 'edit-empty'));
  });
});

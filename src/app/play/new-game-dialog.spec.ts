import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { ColorChoice } from '../core/storage/storage';
import { NewGameDialog } from './new-game-dialog';
import type { NewGameChoice } from './new-game-dialog';

function render(color: ColorChoice, levelId: number): ComponentFixture<NewGameDialog> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<NewGameDialog> = TestBed.createComponent(NewGameDialog);
  fixture.componentRef.setInput('lastColorChoice', color);
  fixture.componentRef.setInput('lastLevelId', levelId);
  fixture.detectChanges();
  return fixture;
}

function element<T extends HTMLElement>(
  fixture: ComponentFixture<NewGameDialog>,
  testId: string,
): T {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

function textOf(fixture: ComponentFixture<NewGameDialog>, testId: string): string {
  return (element(fixture, testId).textContent ?? '').replace(/\s+/g, ' ').trim();
}

function moveSlider(fixture: ComponentFixture<NewGameDialog>, value: number): void {
  const slider: HTMLInputElement = element<HTMLInputElement>(fixture, 'level-slider');
  slider.value = String(value);
  slider.dispatchEvent(new Event('input'));
  fixture.detectChanges();
}

describe('NewGameDialog', () => {
  it('should start on the last used colour and level when opened', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('b', 5);

    fixture.componentInstance.open();
    fixture.detectChanges();

    expect(element<HTMLInputElement>(fixture, 'color-b').checked).toBe(true);
    expect(element<HTMLInputElement>(fixture, 'color-w').checked).toBe(false);
    expect(element<HTMLInputElement>(fixture, 'level-slider').value).toBe('5');
    expect(textOf(fixture, 'level-name')).toBe('Level 5 · Club');
  });

  it('should show the level name and description when the slider moves to 3', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('w', 1);

    moveSlider(fixture, 3);

    expect(textOf(fixture, 'level-name')).toBe('Level 3 · Casual');
    expect(textOf(fixture, 'level-description')).toBe(
      'Sees simple threats, still makes frequent mistakes.',
    );
  });

  it('should emit the chosen colour and level when start is clicked', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('w', 1);
    const started: NewGameChoice[] = [];
    fixture.componentInstance.started.subscribe((choice: NewGameChoice): void => {
      started.push(choice);
    });
    fixture.componentInstance.open();
    element<HTMLInputElement>(fixture, 'color-random').click();
    moveSlider(fixture, 3);

    element<HTMLButtonElement>(fixture, 'start').click();

    expect(started).toEqual([{ colorChoice: 'random', levelId: 3 }]);
    expect(element<HTMLDialogElement>(fixture, 'new-game-dialog').open).toBe(false);
  });

  it('should forget unconfirmed changes when closed and opened again', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('w', 2);
    fixture.componentInstance.open();
    element<HTMLInputElement>(fixture, 'color-b').click();
    moveSlider(fixture, 7);
    element<HTMLDialogElement>(fixture, 'new-game-dialog').close();

    fixture.componentInstance.open();
    fixture.detectChanges();

    expect(element<HTMLInputElement>(fixture, 'color-w').checked).toBe(true);
    expect(element<HTMLInputElement>(fixture, 'level-slider').value).toBe('2');
  });

  it('should open again without throwing when it was closed natively', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('w', 2);
    fixture.componentInstance.open();
    element<HTMLDialogElement>(fixture, 'new-game-dialog').close();

    expect((): void => fixture.componentInstance.open()).not.toThrow();
    expect(element<HTMLDialogElement>(fixture, 'new-game-dialog').open).toBe(true);
  });

  it('should close without emitting when cancel is clicked', () => {
    const fixture: ComponentFixture<NewGameDialog> = render('w', 2);
    const started: NewGameChoice[] = [];
    fixture.componentInstance.started.subscribe((choice: NewGameChoice): void => {
      started.push(choice);
    });
    fixture.componentInstance.open();

    element<HTMLButtonElement>(fixture, 'cancel').click();

    expect(started).toEqual([]);
    expect(element<HTMLDialogElement>(fixture, 'new-game-dialog').open).toBe(false);
  });
});

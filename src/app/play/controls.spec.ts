import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { Controls } from './controls';

function render(canTakeBack: boolean, playing: boolean): ComponentFixture<Controls> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<Controls> = TestBed.createComponent(Controls);
  fixture.componentRef.setInput('canTakeBack', canTakeBack);
  fixture.componentRef.setInput('playing', playing);
  fixture.detectChanges();
  return fixture;
}

function button(fixture: ComponentFixture<Controls>, testId: string): HTMLButtonElement {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

describe('Controls', () => {
  it('should disable take back when it is not possible', () => {
    const fixture: ComponentFixture<Controls> = render(false, true);

    expect(button(fixture, 'take-back').disabled).toBe(true);
    expect(button(fixture, 'resign').disabled).toBe(false);
  });

  it('should disable resign when the game is not being played', () => {
    const fixture: ComponentFixture<Controls> = render(true, false);

    expect(button(fixture, 'resign').disabled).toBe(true);
    expect(button(fixture, 'take-back').disabled).toBe(false);
  });

  it('should keep new game enabled when nothing else is', () => {
    const fixture: ComponentFixture<Controls> = render(false, false);

    expect(button(fixture, 'new-game').disabled).toBe(false);
  });

  it('should emit take back when its button is clicked', () => {
    const fixture: ComponentFixture<Controls> = render(true, true);
    const emitted: string[] = [];
    fixture.componentInstance.takeBack.subscribe((): number => emitted.push('take-back'));

    button(fixture, 'take-back').click();

    expect(emitted).toEqual(['take-back']);
  });

  it('should emit resign when its button is clicked', () => {
    const fixture: ComponentFixture<Controls> = render(true, true);
    const emitted: string[] = [];
    fixture.componentInstance.resign.subscribe((): number => emitted.push('resign'));

    button(fixture, 'resign').click();

    expect(emitted).toEqual(['resign']);
  });

  it('should emit new game when its button is clicked', () => {
    const fixture: ComponentFixture<Controls> = render(false, false);
    const emitted: string[] = [];
    fixture.componentInstance.newGame.subscribe((): number => emitted.push('new-game'));

    button(fixture, 'new-game').click();

    expect(emitted).toEqual(['new-game']);
  });
});

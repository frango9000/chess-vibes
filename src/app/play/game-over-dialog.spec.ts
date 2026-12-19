import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Color } from 'chess.js';
import type { Outcome } from '../core/game/game';
import { GameOverDialog, outcomeText } from './game-over-dialog';

describe('outcomeText', () => {
  it('should say the player wins when the player delivered checkmate', () => {
    expect(outcomeText({ kind: 'checkmate', winner: 'w' }, 'w')).toBe('Checkmate. You win.');
  });

  it('should say the computer wins when the computer delivered checkmate', () => {
    expect(outcomeText({ kind: 'checkmate', winner: 'w' }, 'b')).toBe(
      'Checkmate. The computer wins.',
    );
  });

  it('should say you resigned when the player resigned', () => {
    expect(outcomeText({ kind: 'resigned', winner: 'b' }, 'w')).toBe('You resigned.');
  });

  it('should name stalemate when the draw is a stalemate', () => {
    expect(outcomeText({ kind: 'draw', reason: 'stalemate' }, 'w')).toBe('Draw by stalemate.');
  });

  it('should name the material when the draw is insufficient material', () => {
    expect(outcomeText({ kind: 'draw', reason: 'insufficient-material' }, 'w')).toBe(
      'Draw: not enough pieces left to checkmate.',
    );
  });

  it('should name the repetition when the draw is a threefold repetition', () => {
    expect(outcomeText({ kind: 'draw', reason: 'threefold-repetition' }, 'w')).toBe(
      'Draw by threefold repetition.',
    );
  });

  it('should name the rule when the draw is by the fifty-move rule', () => {
    expect(outcomeText({ kind: 'draw', reason: 'fifty-moves' }, 'w')).toBe(
      'Draw by the fifty-move rule.',
    );
  });

  it('should return no text when the game is still being played', () => {
    expect(outcomeText({ kind: 'playing' }, 'w')).toBe('');
  });

  it('should return no text when the board is paused', () => {
    const outcome: Outcome = {
      kind: 'paused',
      problems: [{ kind: 'missing-king', color: 'w' }],
    };

    expect(outcomeText(outcome, 'w')).toBe('');
  });
});

function render(outcome: Outcome, playerColor: Color): ComponentFixture<GameOverDialog> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<GameOverDialog> = TestBed.createComponent(GameOverDialog);
  fixture.componentRef.setInput('outcome', outcome);
  fixture.componentRef.setInput('playerColor', playerColor);
  fixture.detectChanges();
  return fixture;
}

function element<T extends HTMLElement>(
  fixture: ComponentFixture<GameOverDialog>,
  testId: string,
): T {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

describe('GameOverDialog', () => {
  it('should state the result when opened', () => {
    const fixture: ComponentFixture<GameOverDialog> = render(
      { kind: 'checkmate', winner: 'b' },
      'b',
    );

    fixture.componentInstance.open();

    expect(element<HTMLDialogElement>(fixture, 'game-over-dialog').open).toBe(true);
    expect(element(fixture, 'game-over-message').textContent?.trim()).toBe('Checkmate. You win.');
  });

  it('should emit newGame and close when new game is clicked', () => {
    const fixture: ComponentFixture<GameOverDialog> = render({ kind: 'resigned', winner: 'b' }, 'w');
    let requested: number = 0;
    fixture.componentInstance.newGame.subscribe((): void => {
      requested += 1;
    });
    fixture.componentInstance.open();

    element<HTMLButtonElement>(fixture, 'game-over-new-game').click();

    expect(requested).toBe(1);
    expect(element<HTMLDialogElement>(fixture, 'game-over-dialog').open).toBe(false);
  });

  it('should close without emitting when close is clicked', () => {
    const fixture: ComponentFixture<GameOverDialog> = render({ kind: 'resigned', winner: 'b' }, 'w');
    let requested: number = 0;
    fixture.componentInstance.newGame.subscribe((): void => {
      requested += 1;
    });
    fixture.componentInstance.open();

    element<HTMLButtonElement>(fixture, 'game-over-close').click();

    expect(requested).toBe(0);
    expect(element<HTMLDialogElement>(fixture, 'game-over-dialog').open).toBe(false);
  });
});

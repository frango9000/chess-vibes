import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { ConfirmDialog } from './confirm-dialog';

function render(): ComponentFixture<ConfirmDialog> {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<ConfirmDialog> = TestBed.createComponent(ConfirmDialog);
  fixture.detectChanges();
  return fixture;
}

function element<T extends HTMLElement>(
  fixture: ComponentFixture<ConfirmDialog>,
  testId: string,
): T {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

function queueCloseEvent(fixture: ComponentFixture<ConfirmDialog>): void {
  const dialog: HTMLDialogElement = element<HTMLDialogElement>(fixture, 'confirm-dialog');
  dialog.close = (returnValue?: string): void => {
    if (!dialog.open) {
      return;
    }
    if (returnValue !== undefined) {
      dialog.returnValue = returnValue;
    }
    dialog.removeAttribute('open');
    queueMicrotask((): void => {
      dialog.dispatchEvent(new Event('close'));
    });
  };
}

describe('ConfirmDialog', () => {
  it('should show the message when opened', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();

    fixture.componentInstance.open('Resign this game?');

    expect(element<HTMLDialogElement>(fixture, 'confirm-dialog').open).toBe(true);
    expect(element(fixture, 'confirm-dialog').textContent).toContain('Resign this game?');
  });

  it('should emit confirmed and close when yes is clicked', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    let confirmed: number = 0;
    fixture.componentInstance.confirmed.subscribe((): void => {
      confirmed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLButtonElement>(fixture, 'confirm-yes').click();

    expect(confirmed).toBe(1);
    expect(element<HTMLDialogElement>(fixture, 'confirm-dialog').open).toBe(false);
  });

  it('should close without emitting when no is clicked', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    let confirmed: number = 0;
    fixture.componentInstance.confirmed.subscribe((): void => {
      confirmed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLButtonElement>(fixture, 'confirm-no').click();

    expect(confirmed).toBe(0);
    expect(element<HTMLDialogElement>(fixture, 'confirm-dialog').open).toBe(false);
  });

  it('should emit dismissed when the dialog is closed without an answer', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    let dismissed: number = 0;
    let confirmed: number = 0;
    fixture.componentInstance.dismissed.subscribe((): void => {
      dismissed += 1;
    });
    fixture.componentInstance.confirmed.subscribe((): void => {
      confirmed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLDialogElement>(fixture, 'confirm-dialog').close();

    expect(dismissed).toBe(1);
    expect(confirmed).toBe(0);
  });

  it('should not emit dismissed when yes was clicked', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    let dismissed: number = 0;
    fixture.componentInstance.dismissed.subscribe((): void => {
      dismissed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLButtonElement>(fixture, 'confirm-yes').click();

    expect(dismissed).toBe(0);
  });

  it('should not emit dismissed when yes was clicked and the browser fires close later', async () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    queueCloseEvent(fixture);
    let dismissed: number = 0;
    let confirmed: number = 0;
    fixture.componentInstance.dismissed.subscribe((): void => {
      dismissed += 1;
    });
    fixture.componentInstance.confirmed.subscribe((): void => {
      confirmed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLButtonElement>(fixture, 'confirm-yes').click();
    await Promise.resolve();

    expect(confirmed).toBe(1);
    expect(dismissed).toBe(0);
  });

  it('should emit dismissed when no was clicked and the browser fires close later', async () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    queueCloseEvent(fixture);
    let dismissed: number = 0;
    fixture.componentInstance.dismissed.subscribe((): void => {
      dismissed += 1;
    });
    fixture.componentInstance.open('Resign this game?');

    element<HTMLButtonElement>(fixture, 'confirm-no').click();
    await Promise.resolve();

    expect(dismissed).toBe(1);
  });

  it('should emit dismissed when the dialog is dismissed after an earlier yes', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    let dismissed: number = 0;
    fixture.componentInstance.dismissed.subscribe((): void => {
      dismissed += 1;
    });
    fixture.componentInstance.open('Resign this game?');
    element<HTMLButtonElement>(fixture, 'confirm-yes').click();
    fixture.componentInstance.open('Start a new game?');

    element<HTMLDialogElement>(fixture, 'confirm-dialog').close();

    expect(dismissed).toBe(1);
  });

  it('should close when asked to from outside', () => {
    const fixture: ComponentFixture<ConfirmDialog> = render();
    fixture.componentInstance.open('Resign this game?');

    fixture.componentInstance.close();

    expect(element<HTMLDialogElement>(fixture, 'confirm-dialog').open).toBe(false);
  });
});

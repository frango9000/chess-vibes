import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { OutputEmitterRef, Signal, WritableSignal } from '@angular/core';
import { closeModal, openModal } from './dialog';

@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="dialog" data-testid="confirm-dialog" aria-labelledby="confirm-title">
      <h2 id="confirm-title" class="dialog__title">{{ message() }}</h2>
      <div class="dialog__actions">
        <button type="button" class="btn" data-testid="confirm-yes" (click)="confirm()">Yes</button>
        <button
          type="button"
          class="btn"
          data-testid="confirm-no"
          data-initial-focus
          (click)="dismiss()"
        >
          No
        </button>
      </div>
    </dialog>
  `,
})
export class ConfirmDialog {
  readonly confirmed: OutputEmitterRef<void> = output<void>();

  protected readonly message: WritableSignal<string> = signal<string>('');

  private readonly changeDetector: ChangeDetectorRef = inject(ChangeDetectorRef);
  private readonly dialog: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(message: string): void {
    this.message.set(message);
    this.changeDetector.detectChanges();
    openModal(this.dialog().nativeElement, '[data-initial-focus]');
  }

  protected confirm(): void {
    closeModal(this.dialog().nativeElement);
    this.confirmed.emit();
  }

  protected dismiss(): void {
    closeModal(this.dialog().nativeElement);
  }
}

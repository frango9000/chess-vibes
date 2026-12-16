export function openModal(dialog: HTMLDialogElement, focusSelector: string): void {
  if (!dialog.open) {
    dialog.showModal();
  }
  dialog.querySelector<HTMLElement>(focusSelector)?.focus();
}

export function closeModal(dialog: HTMLDialogElement): void {
  if (dialog.open) {
    dialog.close();
  }
}

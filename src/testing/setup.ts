function showModal(this: HTMLDialogElement): void {
  if (this.open) {
    throw new DOMException('The dialog is already open.', 'InvalidStateError');
  }
  this.setAttribute('open', '');
}

function close(this: HTMLDialogElement): void {
  if (!this.open) {
    return;
  }
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
}

if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = showModal;
}

if (typeof HTMLDialogElement.prototype.close !== 'function') {
  HTMLDialogElement.prototype.close = close;
}

import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import type { Signal } from '@angular/core';
import type { Settings } from '../core/storage/storage';
import { closeModal, openModal } from './dialog';
import { PlayStore } from './play-store';

interface Credit {
  readonly name: string;
  readonly role: string;
  readonly href: string;
}

export const SOURCE_URL: string = 'https://github.com/frango9000/chess-vibes';

const CREDITS: readonly Credit[] = [
  {
    name: 'Stockfish',
    role: 'the chess engine, built for the browser by stockfish.js',
    href: 'https://github.com/nmrugg/stockfish.js',
  },
  {
    name: 'chessground',
    role: 'the board',
    href: 'https://github.com/lichess-org/chessground',
  },
  {
    name: 'chess.js',
    role: 'the rules of chess',
    href: 'https://github.com/jhlywa/chess.js',
  },
  {
    name: 'cburnett piece set',
    role: 'the chess pieces, drawn by Colin M. L. Burnett',
    href: 'https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces',
  },
  {
    name: 'Playfair Display',
    role: 'the masthead typeface',
    href: 'https://fontsource.org/fonts/playfair-display',
  },
  {
    name: 'Courier Prime',
    role: 'the typeface of the move list',
    href: 'https://fontsource.org/fonts/courier-prime',
  },
];

@Component({
  selector: 'app-settings-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="dialog" data-testid="settings-dialog" aria-labelledby="settings-title">
      <h2 id="settings-title" class="dialog__title">Settings</h2>

      <div class="dialog__field">
        <label class="toggle">
          <input
            type="checkbox"
            data-testid="sound-toggle"
            data-initial-focus
            [checked]="settings().soundOn"
            (change)="onSoundChange($event)"
          />
          Sound
        </label>
        <label class="toggle">
          <input
            type="checkbox"
            data-testid="flip-toggle"
            [checked]="settings().boardFlipped"
            (change)="onFlipChange($event)"
          />
          Flip board
        </label>
      </div>

      <section class="dialog__field" data-testid="credits" aria-labelledby="credits-title">
        <h3 id="credits-title" class="dialog__label">Credits</h3>
        <ul class="credits">
          @for (credit of credits; track credit.name) {
            <li>
              <a [href]="credit.href" target="_blank" rel="noopener noreferrer">{{
                credit.name
              }}</a>
              &mdash; {{ credit.role }}
            </li>
          }
        </ul>
        <p class="dialog__text">
          <a data-testid="source-link" [href]="sourceUrl" target="_blank" rel="noopener noreferrer"
            >Source code on GitHub</a
          >
        </p>
      </section>

      <div class="dialog__actions">
        <button type="button" class="btn btn--primary" data-testid="settings-close" (click)="close()">
          Close
        </button>
      </div>
    </dialog>
  `,
})
export class SettingsDialog {
  protected readonly credits: readonly Credit[] = CREDITS;
  protected readonly sourceUrl: string = SOURCE_URL;

  private readonly store: PlayStore = inject(PlayStore);
  private readonly dialog: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly settings: Signal<Settings> = this.store.settings;

  open(): void {
    openModal(this.dialog().nativeElement, '[data-initial-focus]');
  }

  protected onSoundChange(event: Event): void {
    this.store.updateSettings({ soundOn: (event.target as HTMLInputElement).checked });
  }

  protected onFlipChange(event: Event): void {
    this.store.updateSettings({ boardFlipped: (event.target as HTMLInputElement).checked });
  }

  protected close(): void {
    closeModal(this.dialog().nativeElement);
  }
}

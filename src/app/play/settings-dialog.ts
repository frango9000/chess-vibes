import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import type { Signal } from '@angular/core';
import type { Settings } from '../core/storage/storage';
import { closeModal, openModal } from './dialog';
import { PlayStore } from './play-store';
import { SoundPlayer } from './sound';

interface WebPort {
  readonly name: string;
  readonly href: string;
}

interface Credit {
  readonly name: string;
  readonly role: string;
  readonly href: string;
  readonly licence: string;
  readonly port?: WebPort;
}

export const SOURCE_URL: string = 'https://github.com/frango9000/chess-vibes';
export const LICENCE_URL: string =
  'https://github.com/frango9000/chess-vibes/blob/development/LICENSE';

const CREDITS: readonly Credit[] = [
  {
    name: 'Stockfish',
    role: 'the chess engine',
    href: 'https://stockfishchess.org',
    licence: 'GPL-3.0',
    port: { name: 'stockfish.js (nmrugg/stockfish.js)', href: 'https://github.com/nmrugg/stockfish.js' },
  },
  {
    name: 'chessground',
    role: 'the board',
    href: 'https://github.com/lichess-org/chessground',
    licence: 'GPL-3.0-or-later',
  },
  {
    name: 'chess.js',
    role: 'the rules of chess',
    href: 'https://github.com/jhlywa/chess.js',
    licence: 'BSD-2-Clause',
  },
  {
    name: 'cburnett piece set',
    role: 'the chess pieces, drawn by Colin M. L. Burnett',
    href: 'https://commons.wikimedia.org/wiki/Category:SVG_chess_pieces',
    licence: 'GPL-2.0-or-later',
  },
  {
    name: 'Playfair Display',
    role: 'the masthead typeface',
    href: 'https://fontsource.org/fonts/playfair-display',
    licence: 'OFL-1.1',
  },
  {
    name: 'Courier Prime',
    role: 'the typeface of the move list',
    href: 'https://fontsource.org/fonts/courier-prime',
    licence: 'OFL-1.1',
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
        <label class="toggle">
          <input
            type="checkbox"
            data-testid="debug-toggle"
            [checked]="settings().debugMode"
            (change)="onDebugChange($event)"
          />
          Debug mode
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
              &mdash; {{ credit.role }}.
              @if (credit.port; as port) {
                Web port:
                <a [href]="port.href" target="_blank" rel="noopener noreferrer">{{ port.name }}</a>.
              }
              Licence: {{ credit.licence }}.
            </li>
          }
        </ul>
        <p class="dialog__text" data-testid="legal-notice">
          Copyright &copy; 2026 the chess-vibes authors. chess-vibes is free software under the
          GPL-3.0-or-later and comes with no warranty.
          <a data-testid="licence-link" [href]="licenceUrl" target="_blank" rel="noopener noreferrer"
            >Read the licence</a
          >.
        </p>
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
  protected readonly licenceUrl: string = LICENCE_URL;

  private readonly store: PlayStore = inject(PlayStore);
  private readonly sound: SoundPlayer = inject(SoundPlayer);
  private readonly dialog: Signal<ElementRef<HTMLDialogElement>> =
    viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly settings: Signal<Settings> = this.store.settings;

  open(): void {
    openModal(this.dialog().nativeElement, '[data-initial-focus]');
  }

  protected onSoundChange(event: Event): void {
    const soundOn: boolean = (event.target as HTMLInputElement).checked;
    this.store.updateSettings({ soundOn });
    if (soundOn) {
      this.sound.unlock();
    }
  }

  protected onFlipChange(event: Event): void {
    this.store.updateSettings({ boardFlipped: (event.target as HTMLInputElement).checked });
  }

  protected onDebugChange(event: Event): void {
    this.store.updateSettings({ debugMode: (event.target as HTMLInputElement).checked });
  }

  protected close(): void {
    closeModal(this.dialog().nativeElement);
  }
}

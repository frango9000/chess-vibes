import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Mock } from 'vitest';
import { KEY_VALUE_STORE, PlayStore } from './play-store';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { KeyValueStore, Settings } from '../core/storage/storage';
import { SettingsDialog } from './settings-dialog';
import { SoundPlayer } from './sound';

class MemoryStore implements KeyValueStore {
  private readonly items: Map<string, string> = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

interface Harness {
  readonly fixture: ComponentFixture<SettingsDialog>;
  readonly update: Mock<(patch: Partial<Settings>) => void>;
  readonly unlock: Mock<() => void>;
}

function render(): Harness {
  const unlock: Mock<() => void> = vi.fn<() => void>();
  TestBed.configureTestingModule({
    providers: [
      { provide: SoundPlayer, useValue: { play: vi.fn(), unlock } },
      { provide: KEY_VALUE_STORE, useValue: new MemoryStore() },
      { provide: ENGINE_GATEWAY, useValue: { search: vi.fn(), cancel: vi.fn() } },
    ],
  });
  const update: Mock<(patch: Partial<Settings>) => void> = vi
    .spyOn(TestBed.inject(PlayStore), 'updateSettings')
    .mockImplementation((): void => undefined);
  const fixture: ComponentFixture<SettingsDialog> = TestBed.createComponent(SettingsDialog);
  fixture.detectChanges();
  return { fixture, update, unlock };
}

function element<T extends HTMLElement>(
  fixture: ComponentFixture<SettingsDialog>,
  testId: string,
): T {
  return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
}

describe('SettingsDialog', () => {
  it('should show sound on and board not flipped when settings are the defaults', () => {
    const harness: Harness = render();

    expect(element<HTMLInputElement>(harness.fixture, 'sound-toggle').checked).toBe(true);
    expect(element<HTMLInputElement>(harness.fixture, 'flip-toggle').checked).toBe(false);
  });

  it('should turn sound off through the store when the sound toggle is clicked', () => {
    const harness: Harness = render();

    element<HTMLInputElement>(harness.fixture, 'sound-toggle').click();

    expect(harness.update).toHaveBeenCalledWith({ soundOn: false });
  });

  it('should unlock the sound when the sound toggle is switched on', () => {
    const harness: Harness = render();
    const toggle: HTMLInputElement = element<HTMLInputElement>(harness.fixture, 'sound-toggle');
    toggle.click();
    expect(harness.unlock).not.toHaveBeenCalled();

    toggle.click();

    expect(harness.update).toHaveBeenLastCalledWith({ soundOn: true });
    expect(harness.unlock).toHaveBeenCalledTimes(1);
  });

  it('should flip the board through the store when the flip toggle is clicked', () => {
    const harness: Harness = render();

    element<HTMLInputElement>(harness.fixture, 'flip-toggle').click();

    expect(harness.update).toHaveBeenCalledWith({ boardFlipped: true });
  });

  it('should save debug mode when the toggle changes', () => {
    const harness: Harness = render();
    const toggle: HTMLInputElement = element<HTMLInputElement>(harness.fixture, 'debug-toggle');
    expect(toggle.checked).toBe(false);

    toggle.click();

    expect(harness.update).toHaveBeenCalledWith({ debugMode: true });
  });

  it('should open when asked and close when the close button is clicked', () => {
    const harness: Harness = render();

    harness.fixture.componentInstance.open();
    expect(element<HTMLDialogElement>(harness.fixture, 'settings-dialog').open).toBe(true);
    element<HTMLButtonElement>(harness.fixture, 'settings-close').click();

    expect(element<HTMLDialogElement>(harness.fixture, 'settings-dialog').open).toBe(false);
  });

  it('should show the copyright, the free software notice and the licence link when rendered', () => {
    const harness: Harness = render();

    const notice: string = (element(harness.fixture, 'legal-notice').textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();

    expect(notice).toContain('Copyright \u00a9 2026 the chess-vibes authors.');
    expect(notice).toContain('free software under the GPL-3.0-or-later');
    expect(notice).toContain('comes with no warranty');
    expect(
      element<HTMLAnchorElement>(harness.fixture, 'licence-link').getAttribute('href'),
    ).toBe('https://github.com/frango9000/chess-vibes/blob/development/LICENSE');
  });

  it('should name the licence of every credited work when rendered', () => {
    const harness: Harness = render();

    const entries: string[] = Array.from(
      element(harness.fixture, 'credits').querySelectorAll('li'),
    ).map((item: Element): string => (item.textContent ?? '').replace(/\s+/g, ' ').trim());
    const expected: readonly (readonly [string, string])[] = [
      ['Stockfish', 'Licence: GPL-3.0.'],
      ['chessground', 'Licence: GPL-3.0-or-later.'],
      ['chess.js', 'Licence: BSD-2-Clause.'],
      ['cburnett', 'Licence: GPL-2.0-or-later.'],
      ['Playfair Display', 'Licence: OFL-1.1.'],
      ['Courier Prime', 'Licence: OFL-1.1.'],
    ];

    expected.forEach(([name, licence]: readonly [string, string]): void => {
      const entry: string | undefined = entries.find((text: string): boolean =>
        text.startsWith(name),
      );
      expect(entry, name).toContain(licence);
    });
  });

  it('should link Stockfish to its own site and name stockfish.js as the web port', () => {
    const harness: Harness = render();

    const hrefs: string[] = Array.from(
      element(harness.fixture, 'credits').querySelectorAll<HTMLAnchorElement>('a[href]'),
    ).map((anchor: HTMLAnchorElement): string => anchor.getAttribute('href') ?? '');

    expect(hrefs).toContain('https://stockfishchess.org');
    expect(hrefs).toContain('https://github.com/nmrugg/stockfish.js');
    expect(element(harness.fixture, 'credits').textContent).toContain('nmrugg/stockfish.js');
  });

  it('should link every credited work and the source repository when rendered', () => {
    const harness: Harness = render();

    const credits: HTMLElement = element(harness.fixture, 'credits');
    const names: string[] = [
      'Stockfish',
      'chessground',
      'chess.js',
      'cburnett',
      'Playfair Display',
      'Courier Prime',
    ];

    names.forEach((name: string): void => {
      const link: HTMLAnchorElement | undefined = Array.from(
        credits.querySelectorAll<HTMLAnchorElement>('a[href]'),
      ).find((anchor: HTMLAnchorElement): boolean => (anchor.textContent ?? '').includes(name));
      expect(link, name).toBeDefined();
      expect(link?.getAttribute('href')).toMatch(/^https:\/\//);
    });
    expect(
      element<HTMLAnchorElement>(harness.fixture, 'source-link').getAttribute('href'),
    ).toBe('https://github.com/frango9000/chess-vibes');
  });
});

import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Mock } from 'vitest';
import { KEY_VALUE_STORE, PlayStore } from './play-store';
import { ENGINE_GATEWAY } from '../engine/engine-gateway';
import type { KeyValueStore, Settings } from '../core/storage/storage';
import { SettingsDialog } from './settings-dialog';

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
}

function render(): Harness {
  TestBed.configureTestingModule({
    providers: [
      { provide: KEY_VALUE_STORE, useValue: new MemoryStore() },
      { provide: ENGINE_GATEWAY, useValue: { search: vi.fn(), cancel: vi.fn() } },
    ],
  });
  const update: Mock<(patch: Partial<Settings>) => void> = vi
    .spyOn(TestBed.inject(PlayStore), 'updateSettings')
    .mockImplementation((): void => undefined);
  const fixture: ComponentFixture<SettingsDialog> = TestBed.createComponent(SettingsDialog);
  fixture.detectChanges();
  return { fixture, update };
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

  it('should flip the board through the store when the flip toggle is clicked', () => {
    const harness: Harness = render();

    element<HTMLInputElement>(harness.fixture, 'flip-toggle').click();

    expect(harness.update).toHaveBeenCalledWith({ boardFlipped: true });
  });

  it('should open when asked and close when the close button is clicked', () => {
    const harness: Harness = render();

    harness.fixture.componentInstance.open();
    expect(element<HTMLDialogElement>(harness.fixture, 'settings-dialog').open).toBe(true);
    element<HTMLButtonElement>(harness.fixture, 'settings-close').click();

    expect(element<HTMLDialogElement>(harness.fixture, 'settings-dialog').open).toBe(false);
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

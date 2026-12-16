import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import type { Api } from '@lichess-org/chessground/api';
import { CHESSGROUND } from './board/board';
import type { SearchResult } from './core/engine/uci-client';
import type { KeyValueStore } from './core/storage/storage';
import { ENGINE_GATEWAY } from './engine/engine-gateway';
import type { EngineGateway } from './engine/engine-gateway';
import { KEY_VALUE_STORE } from './play/play-store';
import { App } from './app';

class EmptyStore implements KeyValueStore {
  getItem(): string | null {
    return null;
  }

  setItem(): void {
    return;
  }

  removeItem(): void {
    return;
  }
}

class IdleGateway implements EngineGateway {
  search(): Promise<SearchResult> {
    return new Promise<SearchResult>((): void => undefined);
  }

  cancel(): void {
    return;
  }
}

describe('App', () => {
  it('should render the app name and the play page when created', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        { provide: KEY_VALUE_STORE, useValue: new EmptyStore() },
        { provide: ENGINE_GATEWAY, useValue: new IdleGateway() },
        {
          provide: CHESSGROUND,
          useValue: (): Api => ({ set: vi.fn(), destroy: vi.fn() }) as unknown as Api,
        },
      ],
    }).compileComponents();
    const fixture: ComponentFixture<App> = TestBed.createComponent(App);

    await fixture.whenStable();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('h1')).toHaveLength(1);
    expect(root.querySelector('h1')?.textContent).toBe('chess-vibes');
    expect(root.querySelector('app-play')).not.toBeNull();
  });
});

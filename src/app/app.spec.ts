import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  it('should render the app name when created', async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
    const fixture = TestBed.createComponent(App);

    await fixture.whenStable();

    const heading: HTMLElement | null = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(heading?.textContent).toBe('chess-vibes');
  });
});

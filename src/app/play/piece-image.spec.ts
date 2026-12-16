import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { PieceImage } from './piece-image';
import type { PieceColor } from './piece-image';

function render(name: string, color: PieceColor): HTMLElement {
  TestBed.configureTestingModule({});
  const fixture: ComponentFixture<PieceImage> = TestBed.createComponent(PieceImage);
  fixture.componentRef.setInput('name', name);
  fixture.componentRef.setInput('color', color);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('PieceImage', () => {
  it('should carry the chessground piece classes when it renders a piece', () => {
    const element: HTMLElement = render('knight', 'white');

    expect(Array.from(element.classList)).toEqual(
      expect.arrayContaining(['piece', 'knight', 'white']),
    );
  });

  it('should expose the piece as a named image when it renders a piece', () => {
    const element: HTMLElement = render('queen', 'black');

    expect(element.getAttribute('role')).toBe('img');
    expect(element.getAttribute('aria-label')).toBe('queen');
    expect(element.textContent?.trim()).toBe('');
  });

  it('should lay itself out inline in the flow when it renders inside a board wrapper', () => {
    const element: HTMLElement = render('pawn', 'white');

    expect(element.style.position).toBe('static');
    expect(element.style.width).toBe('var(--piece-image-size)');
    expect(element.style.height).toBe('var(--piece-image-size)');
    expect(element.style.zIndex).toBe('auto');
    expect(element.style.willChange).toBe('auto');
  });
});

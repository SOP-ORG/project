import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { CatalogService } from '../../core/services/catalog.service';
import { RoomPlan } from '../../core/utils/ai-room.utils';
import { RoomScannerPage } from './room-scanner.page';

const plan: RoomPlan = {
  summary: 'Wide hall',
  placements: [
    { item: 'Stage', keywords: ['stage'], quantity: 1, x: 0.5, y: 0.3, reason: 'front' },
    { item: 'Tables', keywords: ['table'], quantity: 10, x: 0.4, y: 0.7, reason: 'middle' },
  ],
};

function setup() {
  const calls: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      {
        provide: AiToolsService,
        useValue: {
          roomPlan: (images: unknown) => {
            calls.push(images);
            return of(plan);
          },
        },
      },
      {
        provide: CatalogService,
        useValue: { products: () => of({ items: [], owners: new Map(), categories: [] }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(RoomScannerPage);
  fixture.detectChanges();
  // واجهة داخلية للاختبار: الصور تُقرأ في المتصفح عبر Canvas
  const page = fixture.componentInstance as unknown as {
    image: { set(v: string): void };
    frames: { set(v: string[]): void };
    chooseFrame(i: number): void;
  };
  return { fixture, page, el: fixture.nativeElement as HTMLElement, calls };
}

const analyze = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLButtonElement>('.fields-grid button')].at(-1)!.click();

describe('RoomScannerPage', () => {
  it('sends one photo and shows before, after and compare views', () => {
    const { fixture, page, el, calls } = setup();
    page.image.set('data:image/jpeg;base64,AAA');
    fixture.detectChanges();
    analyze(el);
    fixture.detectChanges();
    expect(calls).toEqual(['AAA']);
    // compare is the default: after layer clipped at 50% with a divider and a slider
    const after = el.querySelector<HTMLElement>('.after')!;
    expect(after.style.clipPath).toContain('50%');
    expect(el.querySelector('.divider')).not.toBeNull();
    expect(el.querySelectorAll('.pin').length).toBe(2);
    expect(el.querySelector('.tag')?.textContent).toContain('Stage × 1');

    const [before, afterBtn] = el.querySelectorAll<HTMLButtonElement>('.compare button');
    before.click();
    fixture.detectChanges();
    expect(el.querySelector('.after')).toBeNull();
    afterBtn.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLElement>('.after')!.style.clipPath).toBe('');
    expect(el.querySelector('.slider')).toBeNull();
  });

  it('sends the chosen video frame first with two other angles', () => {
    const { fixture, page, el, calls } = setup();
    page.frames.set(['data:image/jpeg;base64,F0', 'data:,F1', 'data:,F2', 'data:,F3']);
    page.chooseFrame(2);
    fixture.detectChanges();
    expect(el.querySelectorAll('.frame').length).toBe(4);
    expect(el.querySelector('.frame.on img')?.getAttribute('src')).toBe('data:,F2');
    analyze(el);
    expect(calls[0]).toEqual(['F2', 'F0', 'F1']);
  });

  it('clears the result when another frame is chosen', () => {
    const { fixture, page, el } = setup();
    page.frames.set(['data:,A', 'data:,B']);
    page.chooseFrame(0);
    fixture.detectChanges();
    analyze(el);
    fixture.detectChanges();
    expect(el.querySelectorAll('.pin').length).toBe(2);
    el.querySelectorAll<HTMLButtonElement>('.frame')[1].click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.pin').length).toBe(0);
  });
});

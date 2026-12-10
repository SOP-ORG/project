import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { LayoutOptimizerPage } from './layout-optimizer.page';

function setup() {
  const calls: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      {
        provide: AiToolsService,
        useValue: {
          layoutAdvice: (input: unknown) => {
            calls.push(input);
            return of({
              summary: 'Stage at the front',
              zones: [
                { name: 'Main stage', kind: 'stage', share: 20 },
                { name: 'Tables', kind: 'dining', share: 80 },
              ],
              tips: ['Keep the aisle clear'],
            });
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(LayoutOptimizerPage);
  fixture.detectChanges();
  const page = fixture.componentInstance as unknown as {
    eventType: { set(v: string): void };
    widthM: { set(v: number | null): void };
  };
  return { fixture, page, el: fixture.nativeElement as HTMLElement, calls };
}

const optimizeButton = (el: HTMLElement) =>
  [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    b.textContent?.includes('ai.layout.optimize'),
  )!;

describe('LayoutOptimizerPage', () => {
  it('draws a default plan right away from the event type and room size', () => {
    const { el } = setup();
    expect(el.querySelectorAll('svg .zone').length).toBe(5); // wedding defaults
    expect(el.querySelectorAll('svg .table').length).toBeGreaterThan(0);
    expect(el.textContent).toContain('ai.layout.fromDefaults');
  });

  it('hides the plan and disables AI for an invalid room size', () => {
    const { fixture, page, el } = setup();
    page.widthM.set(2);
    fixture.detectChanges();
    expect(el.querySelector('.floor svg')).toBeNull();
    expect(el.textContent).toContain('ai.designer.enterDims');
    expect(optimizeButton(el).disabled).toBe(true);
  });

  it('uses the AI zones and tips, and resets when the event type changes', () => {
    const { fixture, page, el, calls } = setup();
    optimizeButton(el).click();
    fixture.detectChanges();
    expect(calls[0]).toMatchObject({ eventType: 'Wedding', guests: 150, width: 20, length: 30 });
    expect(el.querySelectorAll('svg .zone').length).toBe(2);
    expect(el.textContent).toContain('Keep the aisle clear');
    expect(el.textContent).toContain('ai.layout.fromAi');

    page.eventType.set('Conference');
    fixture.detectChanges();
    expect(el.querySelectorAll('svg .zone').length).toBe(4);
    expect(el.textContent).not.toContain('Keep the aisle clear');
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { EventPlan, Product, User } from '../../core/models';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { EventPlanningService, EventRequest } from '../../core/services/event-planning.service';
import { SustainabilityPage } from './sustainability.page';

const event = {
  id: 'e1',
  name: 'Wedding',
  type: 'Wedding',
  date: '2099-05-01',
  location: 'Amman',
  attendees: 100,
  requirements: [],
} as unknown as EventPlan;

const requests: EventRequest[] = [
  {
    kind: 'rental',
    r: { id: 'r1', companyId: 'c1', quantity: 40, status: 'Approved', deliveryCity: 'Amman' },
  } as unknown as EventRequest,
  {
    kind: 'order',
    r: {
      id: 'o1',
      companyId: 'c2',
      status: 'Approved',
      deliveryCity: 'Amman',
      items: [{ quantity: 10 }],
    },
  } as unknown as EventRequest,
];

const products = [
  { id: 'p1', name: 'Reusable glass cups', keywords: [], offerType: 'rent' },
  { id: 'p2', name: 'Paper plates', keywords: [], offerType: 'sale', salePrice: 2 },
] as unknown as Product[];

function setup() {
  const calls: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'u1' }) } },
      {
        provide: EventPlanningService,
        useValue: {
          visibleTo: () => of([{ event }]),
          requestsOf: () => of(requests),
        },
      },
      {
        provide: CatalogService,
        useValue: {
          products: () => of({ items: products, owners: new Map(), categories: [] }),
          approvedOwners: () =>
            of(
              new Map<string, User>([
                ['c1', { id: 'c1', business: { city: 'Amman' } } as User],
                ['c2', { id: 'c2', business: { city: 'Irbid' } } as User],
              ]),
            ),
        },
      },
      {
        provide: AiToolsService,
        useValue: {
          sustainabilityAdvice: (eventFacts: string, metricFacts: string) => {
            calls.push(metricFacts);
            return of({
              summary: 'Mostly rented',
              ideas: [{ title: 'Rent the cups', detail: 'Glass instead of paper.' }],
              greenKeywords: ['cups'],
            });
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(SustainabilityPage);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, calls };
}

describe('SustainabilityPage', () => {
  it('shows the green score computed from the real requests', () => {
    const { el } = setup();
    // 80% rented → 40, 2 suppliers → 20, 1 of 2 local → 12.5
    expect(el.querySelector('.score b')?.textContent).toBe('73');
    expect(el.textContent).toContain('80%');
    expect(el.textContent).toContain('1 / 2');
  });

  it('sends the computed numbers to the AI and shows ideas and real products', () => {
    const { fixture, el, calls } = setup();
    [...el.querySelectorAll<HTMLButtonElement>('button')]
      .find((b) => b.textContent?.includes('ai.green.advise'))!
      .click();
    fixture.detectChanges();
    expect(calls[0]).toContain('Rent share: 80%');
    expect(el.textContent).toContain('Rent the cups');
    const links = [...el.querySelectorAll('.products a')].map((a) => a.textContent?.trim());
    expect(links).toEqual(['Reusable glass cups']);
  });
});

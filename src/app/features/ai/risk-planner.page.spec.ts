import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { EventPlan, Order, Product, User } from '../../core/models';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { ProductsApiService, ServicesApiService } from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { RiskPlannerPage } from './risk-planner.page';

const me = { id: 'u1', role: 'Customer' } as User;
const event = {
  id: 'e1',
  customerId: 'u1',
  name: 'Wedding',
  type: 'Wedding',
  date: '2099-06-01',
  location: 'Hall',
  attendees: 100,
  budget: 1000,
  requirements: [{ id: 'q1', title: 'Chairs', categoryId: 'cat1', quantity: 50, status: 'Needed' }],
  tasks: [],
  team: [],
  schedule: [],
  createdAt: '',
} as unknown as EventPlan;

const products = [
  {
    id: 'p1',
    name: 'Gold chair',
    categoryId: 'cat1',
    companyId: 'c1',
    ratingAvg: 4.5,
    deliveryCompanyIds: ['d1'],
  },
  {
    id: 'p2',
    name: 'No delivery chair',
    categoryId: 'cat1',
    companyId: 'c1',
    ratingAvg: 5,
    deliveryCompanyIds: [],
  },
] as unknown as Product[];

const pending = {
  id: 'o1',
  status: 'Pending',
  customerId: 'u1',
  companyId: 'c2',
  items: [{ productId: 'p1', name: 'Gold chair', quantity: 10, unitPrice: 5 }],
  totalCost: 50,
} as unknown as Order;

function setup() {
  const aiCalls: string[][] = [];
  const mutations: unknown[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { currentUser: () => me } },
      {
        provide: EventPlanningService,
        useValue: {
          visibleTo: () => of([{ event, role: 'owner' }]),
          requestsOf: () => of([{ kind: 'order', r: pending }]),
          mutate: (_id: string, _u: User, _p: string, fn: (e: EventPlan) => Partial<EventPlan>) => {
            const change = fn(event);
            mutations.push(change);
            return of({ ...event, ...change });
          },
        },
      },
      { provide: CatalogService, useValue: { approvedOwners: () => of(new Map([['c1', me]])) } },
      { provide: ProductsApiService, useValue: { getAll: () => of(products) } },
      { provide: ServicesApiService, useValue: { getAll: () => of([]) } },
      {
        provide: AiToolsService,
        useValue: {
          riskPlans: (_c: string, lines: string[], ids: string[]) => {
            aiCalls.push(lines);
            return of({ plans: new Map([[ids[0], ['Step one', 'Step two']]]), extra: [] });
          },
        },
      },
      { provide: ToastService, useValue: { success: () => {}, error: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(RiskPlannerPage);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, aiCalls, mutations };
}

describe('RiskPlannerPage', () => {
  it('shows code-detected risks with ready advice and real alternatives', () => {
    const { el } = setup();
    const risks = el.querySelectorAll('li.risk');
    // the pending order and the uncovered requirement
    expect(risks.length).toBe(2);
    expect(el.querySelectorAll('.advice').length).toBe(2);
    // alternatives exclude the product that cannot be delivered
    const backups = [...el.querySelectorAll('.backups a')].map((a) => a.textContent?.trim());
    expect(backups).toContain('Gold chair');
    expect(backups).not.toContain('No delivery chair');
    // the owner gets a link to the pending request
    expect(el.querySelector('a[href="/me/orders/o1"]')).not.toBeNull();
  });

  it('asks the AI for plans and shows the steps', () => {
    const { fixture, el, aiCalls } = setup();
    el.querySelector<HTMLButtonElement>('.controls button')!.click();
    fixture.detectChanges();
    expect(aiCalls[0][0]).toMatch(/^R1 \[/);
    expect(el.querySelector('.steps')?.textContent).toContain('Step one');
  });

  it('adds a risk plan as event tasks', () => {
    const { fixture, el, mutations } = setup();
    const add = [...el.querySelectorAll<HTMLButtonElement>('.risk-actions button')][0];
    add.click();
    fixture.detectChanges();
    const tasks = (mutations[0] as { tasks: { title: string }[] }).tasks;
    expect(tasks.length).toBe(1);
    expect(el.querySelector('.added')).not.toBeNull();
  });
});

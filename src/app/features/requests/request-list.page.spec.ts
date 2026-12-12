import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Order, User } from '../../core/models';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { BookingChangeService } from '../../core/services/booking-change.service';
import { DeliveryService } from '../../core/services/delivery.service';
import { RequestFlowService } from '../../core/services/request-flow.service';
import { ToastService } from '../../core/services/toast.service';
import { RequestListPage } from './request-list.page';

const order = (id: string, over: Partial<Order> = {}): Order =>
  ({
    id,
    customerId: 'u1',
    companyId: 'c1',
    items: [{ productId: 'p1', name: 'كرسي', quantity: 3, unitPrice: 10 }],
    addressId: 'a1',
    deliveryCandidateIds: [],
    deliveryCity: 'عمّان',
    deliveryFee: 5,
    setupFee: 0,
    totalCost: 35,
    status: 'Confirmed',
    paymentMethod: 'Card',
    paidAt: '2026-12-01T10:00:00Z',
    createdAt: '2026-12-01T09:00:00Z',
    ...over,
  }) as Order;

const me = {
  id: 'u1',
  role: 'Customer',
  fullName: 'عميل',
  addresses: [{ id: 'a1', label: 'البيت', city: 'عمّان', street: 'شارع 1' }],
} as unknown as User;

const company = {
  id: 'c1',
  fullName: 'مالك',
  phone: '0790000000',
  email: 'c@example.com',
  business: { name: 'شركة الاختبار' },
} as unknown as User;

function setup(id?: string) {
  const userCalls: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { currentUser: () => me } },
      {
        provide: RequestFlowService,
        useValue: { applyLazyTransitions: (_: string, l: unknown) => of(l) },
      },
      { provide: DeliveryService, useValue: { forCustomer: () => of([]), forOwner: () => of([]) } },
      { provide: BookingChangeService, useValue: { revertOverdue: (l: unknown) => of(l) } },
      { provide: OrdersApiService, useValue: { getAll: () => of([order('1'), order('2')]) } },
      { provide: RentalsApiService, useValue: { getAll: () => of([]) } },
      { provide: BookingsApiService, useValue: { getAll: () => of([]) } },
      { provide: ProductsApiService, useValue: { getById: () => of(null) } },
      { provide: ServicesApiService, useValue: { getById: () => of(null) } },
      {
        provide: UsersApiService,
        useValue: {
          getById: (uid: string) => {
            userCalls.push(uid);
            return of(company);
          },
        },
      },
      { provide: MatDialog, useValue: {} },
      { provide: ToastService, useValue: { success: () => {}, error: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(RequestListPage);
  fixture.componentRef.setInput('kind', 'order');
  if (id) fixture.componentRef.setInput('id', id);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, userCalls };
}

describe('RequestListPage', () => {
  it('lists every order with a link to its details', () => {
    const { el } = setup();
    expect(el.querySelectorAll('article.card').length).toBe(2);
    expect(el.querySelector('a.title-link')?.getAttribute('href')).toMatch(/\/[12]$/);
    expect(el.querySelector('.detail-grid')).toBeNull();
  });

  it('shows one order with items, costs, payment, supplier and address', () => {
    const { el, userCalls } = setup('2');
    expect(el.querySelectorAll('article.card').length).toBe(1);
    expect(el.querySelector('mat-button-toggle-group')).toBeNull();
    const grid = el.querySelector('.detail-grid')!;
    expect(grid).not.toBeNull();
    // البند: الكمية والمجموع
    const cells = [...grid.querySelectorAll('.lines tbody td')].map((td) => td.textContent!.trim());
    expect(cells[0]).toContain('كرسي');
    expect(cells[1]).toBe('3');
    // سطور التكلفة: المنتجات، التوصيل، الإجمالي
    expect(grid.querySelectorAll('.facts.money dt').length).toBe(3);
    // المورّد يُجلب مرة واحدة ويظهر اسمه التجاري ورابط ملفه
    expect(userCalls).toEqual(['c1']);
    const supplier = grid.querySelector('a[href="/businesses/c1"]');
    expect(supplier?.textContent).toContain('شركة الاختبار');
    expect(grid.textContent).toContain('شارع 1');
  });

  it('shows a not-found state for an order that is not in the list', () => {
    const { el } = setup('99');
    expect(el.querySelector('article.card')).toBeNull();
    expect(el.querySelector('app-empty-state')).not.toBeNull();
  });
});

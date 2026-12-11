import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import {
  CategoriesApiService,
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { AccountAdminService } from '../../core/services/account-admin.service';
import { AuthService } from '../../core/services/auth.service';
import { StatsService } from '../../core/services/stats.service';
import { ModerationService } from '../../core/services/moderation.service';
import { ManageBusinessesPage } from './businesses/manage-businesses.page';
import { ManageCategoriesPage } from './categories/manage-categories.page';
import { ModerationPage } from './moderation/moderation.page';
import { AdminRequestsPage } from './requests/admin-requests.page';
import { AdminServicesPage } from './services/admin-services.page';
import { AdminProductsPage } from './products/admin-products.page';
import { ManageUsersPage } from './users/manage-users.page';

const now = new Date().toISOString();
const user = (i: number, over: Record<string, unknown> = {}) => ({
  id: String(i),
  fullName: `User ${i}`,
  email: `u${i}@x.io`,
  phone: `07000000${i}`,
  role: 'Customer',
  status: 'Approved',
  createdAt: now,
  ...over,
});

function setup(providers: unknown[]) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideTranslateService(), ...(providers as never[])],
  });
}

describe('admin pages (kit design)', () => {
  it('users: paginates 8 per page, shows KPIs and filters by status', () => {
    const list = Array.from({ length: 20 }, (_, i) =>
      user(i + 1, i % 5 === 0 ? { status: 'Suspended' } : {}),
    );
    setup([
      { provide: UsersApiService, useValue: { getAll: () => of(list) } },
      { provide: AccountAdminService, useValue: {} },
      { provide: AuthService, useValue: { currentUser: () => ({ id: '999' }) } },
    ]);
    const fixture = TestBed.createComponent(ManageUsersPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(8);
    expect(el.querySelectorAll('.kpi').length).toBe(4);
    // الصفحات: 20 مستخدماً / 8 = 3 صفحات
    expect(el.querySelectorAll('app-kit-pager nav button:not([aria-label])').length).toBe(3);

    const status = el.querySelectorAll<HTMLSelectElement>('select')[1];
    status.value = 'Suspended';
    status.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(4);
  });

  it('businesses: opens on All and highlights pending ones as needing action', () => {
    const list = [
      user(1, { role: 'Company', status: 'Pending', business: { name: 'Acme', city: 'Amman' } }),
      user(2, { role: 'ServiceProvider', status: 'Approved', business: { name: 'Bee' } }),
    ];
    setup([{ provide: AccountAdminService, useValue: { businesses: () => of(list) } }]);
    const fixture = TestBed.createComponent(ManageBusinessesPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const cards = Array.from(el.querySelectorAll('.kit-card'));
    expect(cards.length).toBe(2);
    expect(cards.filter((c) => c.classList.contains('kit-attn')).length).toBe(1);
    expect(el.querySelector('.kit-card.kit-attn .kit-btn.primary')).not.toBeNull();
  });

  it('categories: opens on All, counts per kind and lists the selection', () => {
    const cats = [
      { id: '1', nameAr: 'كراسي', nameEn: 'Chairs', appliesTo: 'product', icon: 'chair' },
      { id: '2', nameAr: 'قاعات', nameEn: 'Halls', appliesTo: 'venue', icon: '' },
    ];
    setup([
      { provide: CategoriesApiService, useValue: { getAll: () => of(cats) } },
      { provide: ProductsApiService, useValue: { getAll: () => of([{ categoryId: '1' }]) } },
      { provide: ServicesApiService, useValue: { getAll: () => of([]) } },
    ]);
    const fixture = TestBed.createComponent(ManageCategoriesPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kpi').length).toBe(4);
    // يفتح على «الكل» فيعرض التصنيفين معاً
    expect(el.querySelectorAll('.kit-card').length).toBe(2);
    // تصنيف مستخدَم لا يُحذف
    expect(el.querySelector<HTMLButtonElement>('.kit-more.del')?.disabled).toBe(true);
  });

  it('moderation: shows reviews with a low-rating alert', () => {
    const reviews = [
      { id: 'r1', rating: 1, comment: 'bad', targetType: 'product', targetId: '5', createdAt: now },
      {
        id: 'r2',
        rating: 5,
        comment: 'great',
        targetType: 'product',
        targetId: '6',
        createdAt: now,
      },
    ];
    setup([
      {
        provide: ModerationService,
        useValue: { reviews: () => of(reviews), comments: () => of([]) },
      },
    ]);
    const fixture = TestBed.createComponent(ModerationPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kit-card').length).toBe(2);
    expect(el.querySelectorAll('.kit-attn').length).toBe(1);
  });

  it('products: stock tones, stars and filters', () => {
    const product = (id: string, over: Record<string, unknown> = {}) => ({
      id,
      companyId: 'c1',
      categoryId: 'k1',
      name: `P${id}`,
      images: [],
      offerType: 'both',
      salePrice: 10,
      totalQuantity: 20,
      soldQuantity: 0,
      ratingAvg: 0,
      ratingCount: 0,
      ...over,
    });
    const products = [
      product('1'),
      product('2', { totalQuantity: 3 }),
      product('3', { totalQuantity: 4, soldQuantity: 4, ratingAvg: 4.5, ratingCount: 2 }),
    ];
    setup([
      { provide: ProductsApiService, useValue: { getAll: () => of(products) } },
      { provide: UsersApiService, useValue: { getAll: () => of([]) } },
      {
        provide: CategoriesApiService,
        useValue: {
          getAll: () =>
            of([
              { id: 'k1', nameAr: 'كراسي', nameEn: 'Chairs', appliesTo: 'product', icon: 'chair' },
            ]),
        },
      },
    ]);
    const fixture = TestBed.createComponent(AdminProductsPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(3);
    expect(el.querySelectorAll('.kit-t-danger.tone').length).toBe(1);
    expect(el.querySelectorAll('.kit-t-warn.tone').length).toBe(1);
    expect(el.querySelectorAll('.stars').length).toBe(1);

    const stock = el.querySelectorAll<HTMLSelectElement>('select')[2];
    stock.value = 'out';
    stock.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(1);
  });

  it('services: type filter narrows the table and resets the category', () => {
    const svc = (id: string, type: string) => ({
      id,
      providerId: 'p1',
      categoryId: 'k',
      type,
      name: `S${id}`,
      images: [],
      pricingModel: 'perBooking',
      basePrice: 50,
      ratingAvg: 4,
      ratingCount: 3,
    });
    setup([
      {
        provide: ServicesApiService,
        useValue: { getAll: () => of([svc('1', 'service'), svc('2', 'venue'), svc('3', 'venue')]) },
      },
      { provide: UsersApiService, useValue: { getAll: () => of([]) } },
      { provide: CategoriesApiService, useValue: { getAll: () => of([]) } },
    ]);
    const fixture = TestBed.createComponent(AdminServicesPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(3);
    const type = el.querySelectorAll<HTMLSelectElement>('select')[0];
    type.value = 'venue';
    type.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(2);
  });

  it('requests: lists only orders/rentals and filters by status bucket', () => {
    const req = (kind: string, id: string, status: string) => ({
      kind,
      r: {
        id,
        customerId: 'u1',
        companyId: 'c1',
        status,
        totalCost: 10,
        deposit: 0,
        createdAt: now,
      },
    });
    setup([
      {
        provide: StatsService,
        useValue: {
          platformData: () =>
            of({
              users: [user(1, { id: 'u1', fullName: 'Sara Ali' })],
              requests: [
                req('order', 'o1', 'Pending'),
                req('rental', 'r1', 'Completed'),
                req('booking', 'b1', 'Pending'),
              ],
            }),
        },
      },
    ]);
    const fixture = TestBed.createComponent(AdminRequestsPage);
    fixture.componentRef.setInput('kind', 'orders');
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelectorAll('.kit-row:not(.head)').length).toBe(2);
    expect(el.querySelectorAll('.kit-pill.tone').length).toBe(2);
    expect(el.textContent).toContain('SA');
  });
});

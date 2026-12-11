import { computed, Signal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Product, User } from '../../../core/models';
import {
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CartService, NewCartItem } from '../../../core/services/cart.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { ToastService } from '../../../core/services/toast.service';
import { ProductOrderViewComponent } from './product-order-view.component';

type Harness = {
  buyForm: FormGroup<{ quantity: FormControl<number> }>;
  rentForm: FormGroup<{
    quantity: FormControl<number>;
    startDate: FormControl<string>;
    endDate: FormControl<string>;
  }>;
  saleAvailable: Signal<number>;
  rentAvailable: Signal<number>;
  canOrder: Signal<boolean>;
  addToCartBuy(): void;
  addToCartRent(): void;
  changeQuantity(delta: number, rent?: boolean): void;
};
const p = {
  id: 'shelf-p1',
  companyId: 'company1',
  name: 'Event chair',
  description: 'Event seating',
  images: [],
  offerType: 'both',
  salePrice: 40,
  dailyPrice: 3,
  weeklyPrice: 18,
  deposit: 10,
  setupFee: 2,
  totalQuantity: 5,
  soldQuantity: 0,
  specifications: [],
  deliveryCompanyIds: ['delivery1'],
  earlyReturnFeePercent: 0,
  ratingCount: 0,
  ratingAvg: 0,
  createdAt: '2026-12-01',
} as unknown as Product;
let role = 'Customer',
  logged = true;
let entries = signal<(NewCartItem & { key: string })[]>([]);
let add = vi.fn();
beforeEach(() => {
  role = 'Customer';
  logged = true;
  entries = signal([]);
  add = vi.fn((item: NewCartItem) =>
    entries.update((items) => [
      ...items,
      {
        ...item,
        key:
          item.kind === 'buy'
            ? `buy:${item.productId}`
            : `rent:${item.productId}:${item.startDate}:${item.endDate}`,
      },
    ]),
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
  TestBed.configureTestingModule({
    imports: [ProductOrderViewComponent],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: ProductsApiService, useValue: { getById: () => of(p) } },
      {
        provide: UsersApiService,
        useValue: {
          getById: () =>
            of({
              id: 'company1',
              status: 'Approved',
              business: { name: 'Event supplier' },
            } as User),
        },
      },
      { provide: RentalsApiService, useValue: { getAll: () => of([]) } },
      { provide: OrdersApiService, useValue: { getAll: () => of([]) } },
      {
        provide: CatalogService,
        useValue: { products: () => of({ items: [], owners: new Map() }) },
      },
      { provide: AuthService, useValue: { isLoggedIn: () => logged, role: () => role } },
      {
        provide: CartService,
        useValue: {
          items: entries.asReadonly(),
          count: computed(() => entries().reduce((n, i) => n + i.quantity, 0)),
          add,
        },
      },
      { provide: ToastService, useValue: { success: vi.fn(), error: vi.fn() } },
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});
async function render() {
  const fixture = TestBed.createComponent(ProductOrderViewComponent);
  fixture.componentRef.setInput('id', p.id);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance as unknown as Harness };
}
describe('shelf purchase controller reuse', () => {
  it('loads the real availability controller and adds a valid purchase with its delivery metadata', async () => {
    const { page } = await render();
    expect(page.saleAvailable()).toBe(5);
    page.buyForm.controls.quantity.setValue(2);
    page.addToCartBuy();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'buy',
        quantity: 2,
        unitPrice: 40,
        deliveryCompanyIds: ['delivery1'],
        setupFee: 2,
      }),
    );
  });
  it('rejects invalid quantities and combined quantities exceeding stock', async () => {
    const { page } = await render();
    page.buyForm.controls.quantity.setValue(6);
    page.addToCartBuy();
    expect(add).not.toHaveBeenCalled();
    page.buyForm.controls.quantity.setValue(4);
    page.addToCartBuy();
    expect(add).toHaveBeenCalledTimes(1);
    page.buyForm.controls.quantity.setValue(2);
    page.addToCartBuy();
    expect(add).toHaveBeenCalledTimes(1);
  });
  it('uses real rental dates, pricing and validation', async () => {
    const { page } = await render();
    expect(page.rentAvailable()).toBe(5);
    page.rentForm.controls.quantity.setValue(2);
    page.addToCartRent();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'rent',
        quantity: 2,
        pricing: expect.objectContaining({ dailyPrice: 3, deposit: 10 }),
      }),
    );
    const values = page.rentForm.getRawValue();
    page.rentForm.patchValue({ startDate: values.endDate, endDate: values.startDate });
    page.addToCartRent();
    expect(add).toHaveBeenCalledTimes(1);
  });
  it('preserves a product destination when a guest needs to sign in', async () => {
    logged = false;
    const { page } = await render();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.addToCartBuy();
    expect(add).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { returnUrl: '/products/shelf-p1' },
    });
  });
  it('keeps business accounts in browse-only mode', async () => {
    role = 'Company';
    const { page, fixture } = await render();
    expect(page.canOrder()).toBe(false);
    expect(fixture.nativeElement.querySelector('.add')).toBeNull();
    page.addToCartBuy();
    page.addToCartRent();
    expect(add).not.toHaveBeenCalled();
  });
});

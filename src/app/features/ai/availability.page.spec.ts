import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { OrdersApiService, RentalsApiService } from '../../core/services/api';
import { CatalogService } from '../../core/services/catalog.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { ToastService } from '../../core/services/toast.service';
import { AvailabilityPage } from './availability.page';

describe('Availability assistant inventory failures', () => {
  it('does not treat unavailable reservation data as empty inventory', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: {} },
        { provide: AiFeaturesService, useValue: {} },
        {
          provide: CatalogService,
          useValue: { products: () => of({ items: [], categories: [], owners: new Map() }) },
        },
        {
          provide: RentalsApiService,
          useValue: { getAll: () => throwError(() => new Error('offline')) },
        },
        { provide: OrdersApiService, useValue: { getAll: () => of([]) } },
        { provide: AiToolsService, useValue: {} },
        { provide: CartService, useValue: { items: () => [] } },
        { provide: AuthService, useValue: { isLoggedIn: () => false, role: () => null } },
        { provide: ToastService, useValue: {} },
        { provide: Router, useValue: {} },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new AvailabilityPage()) as unknown as {
      ngOnInit(): void;
      data: () => unknown;
      plan: () => unknown;
      error: () => string;
    };
    c.ngOnInit();
    expect(c.data()).toBeNull();
    expect(c.plan()).toBeNull();
    expect(c.error()).toBe('ai.availability.loadFailed');
  });
});

describe('Availability split to cart', () => {
  it('adds every part of the split once, even when pressed again', () => {
    const added: { key: string; quantity: number }[] = [];
    const product = (id: string) => ({
      id,
      companyId: `c-${id}`,
      name: 'Chair',
      images: [],
      totalQuantity: 100,
      soldQuantity: 0,
      deposit: 0,
      keywords: [],
      offerType: 'sale',
      salePrice: 5,
      categoryId: '1',
      deliveryCompanyIds: [],
    });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: {} },
        { provide: AiFeaturesService, useValue: {} },
        { provide: AiToolsService, useValue: {} },
        { provide: CatalogService, useValue: {} },
        { provide: RentalsApiService, useValue: {} },
        { provide: OrdersApiService, useValue: {} },
        {
          provide: CartService,
          useValue: {
            items: () => added,
            add: (i: { productId: string; quantity: number }) =>
              added.push({ key: `buy:${i.productId}`, quantity: i.quantity }),
            setQuantity: (key: string, quantity: number) =>
              (added.find((i) => i.key === key)!.quantity = quantity),
          },
        },
        { provide: AuthService, useValue: { isLoggedIn: () => true, role: () => 'Customer' } },
        { provide: ToastService, useValue: { success: () => undefined } },
        { provide: Router, useValue: {} },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new AvailabilityPage()) as unknown as {
      data: { set(v: unknown): void };
      request: { set(v: unknown): void };
      plan: () => { status: string };
      addSplit(): void;
    };
    c.data.set({
      catalog: { items: [product('a'), product('b')], categories: [], owners: new Map() },
      rentals: [],
      orders: [],
    });
    c.request.set({
      keywords: ['Chair'],
      categoryIds: [],
      mode: 'buy',
      quantity: 150,
      start: null,
      end: null,
    });
    expect(c.plan().status).toBe('split');
    c.addSplit();
    c.addSplit();
    expect(added.map((i) => i.quantity)).toEqual([100, 50]);
  });
});

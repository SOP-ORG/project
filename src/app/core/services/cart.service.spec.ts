import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from './auth.service';
import { CartService, NewCartItem } from './cart.service';

const pricing = { dailyPrice: 10, weeklyPrice: 60, deposit: 5 };
const base = { productId: 'p1', companyId: 'c1', name: 'Chair', deliveryCompanyIds: ['d1'], setupFee: 0 };
const buy = (quantity: number): NewCartItem => ({ ...base, kind: 'buy', quantity, unitPrice: 45, setup: false });
const rent = (quantity: number, startDate: string, endDate: string): NewCartItem => ({
  ...base,
  kind: 'rent',
  quantity,
  startDate,
  endDate,
  pricing,
});

describe('CartService.replace', () => {
  let cart: CartService;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { currentUser: signal(null) } }] });
    cart = TestBed.inject(CartService);
  });

  it('edits a rental period in place, changing its key', () => {
    cart.add(buy(1));
    cart.add(rent(2, '2026-12-20', '2026-12-22'));
    const key = cart.replace('rent:p1:2026-12-20:2026-12-22', rent(3, '2026-12-25', '2026-12-28'));
    expect(key).toBe('rent:p1:2026-12-25:2026-12-28');
    expect(cart.items().map((i) => i.key)).toEqual(['buy:p1', key]);
    expect(cart.items()[1].quantity).toBe(3);
  });

  it('switches a purchase to a rental, in the same position', () => {
    cart.add(buy(2));
    cart.add(rent(1, '2026-12-20', '2026-12-21'));
    cart.replace('buy:p1', rent(2, '2026-12-30', '2026-12-31'));
    expect(cart.items().map((i) => i.kind)).toEqual(['rent', 'rent']);
    expect(cart.items()[0].key).toBe('rent:p1:2026-12-30:2026-12-31');
  });

  it('merges into an existing line instead of duplicating it', () => {
    cart.add(rent(2, '2026-12-20', '2026-12-22'));
    cart.add(rent(1, '2026-12-25', '2026-12-27'));
    cart.replace('rent:p1:2026-12-25:2026-12-27', rent(1, '2026-12-20', '2026-12-22'));
    expect(cart.items()).toHaveLength(1);
    expect(cart.items()[0].quantity).toBe(3);
  });

  it('ignores a key that is no longer in the cart', () => {
    cart.add(buy(1));
    cart.replace('missing', buy(5));
    expect(cart.items()).toHaveLength(1);
    expect(cart.items()[0].quantity).toBe(1);
  });
});

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrdersApiService, ProductsApiService, RentalsApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { CartItemEditorComponent } from './cart-item-editor.component';

const product = {
  id: 'p1',
  companyId: 'c1',
  name: 'Chair',
  images: [],
  offerType: 'both',
  salePrice: 45,
  dailyPrice: 10,
  deposit: 5,
  totalQuantity: 10,
  soldQuantity: 0,
  deliveryCompanyIds: ['d1'],
  setupFee: 0,
};

describe('CartItemEditorComponent', () => {
  let fixture: ComponentFixture<CartItemEditorComponent>;
  let cart: CartService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [CartItemEditorComponent],
      providers: [
        provideTranslateService(),
        { provide: AuthService, useValue: { currentUser: signal(null) } },
        { provide: CurrencyService, useValue: { currency: () => 'JOD', rate: () => 1, convert: (n: number) => n } },
        { provide: ProductsApiService, useValue: { getById: () => of(product) } },
        { provide: RentalsApiService, useValue: { getAll: () => of([]) } },
        { provide: OrdersApiService, useValue: { getAll: () => of([]) } },
      ],
    });
    cart = TestBed.inject(CartService);
    cart.add({
      kind: 'buy', productId: 'p1', companyId: 'c1', name: 'Chair', quantity: 2, unitPrice: 45,
      deliveryCompanyIds: ['d1'], setupFee: 0, setup: false,
    });
    fixture = TestBed.createComponent(CartItemEditorComponent);
    fixture.componentRef.setInput('item', cart.items()[0]);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const protectedOf = () => fixture.componentInstance as unknown as Record<string, any>;

  it('loads live availability and offers both modes when the product supports both', () => {
    expect(protectedOf()['available']()).toBe(10);
    expect(el().querySelectorAll('.seg button')).toHaveLength(2);
  });

  it('blocks a quantity above what is available and keeps save disabled', () => {
    protectedOf()['quantity'].set(11);
    fixture.detectChanges();
    expect(protectedOf()['problem']()?.key).toBe('validation.maxQuantity');
    expect((el().querySelector('.btns button.mat-mdc-unelevated-button, .btns button:last-child') as HTMLButtonElement).disabled).toBe(true);
  });

  it('saves a switch from buying to renting with the new dates', () => {
    const c = protectedOf();
    c['mode'].set('rent');
    c['start'].set(addDays(todayLocal(), 5));
    c['end'].set(addDays(todayLocal(), 7));
    c['quantity'].set(3);
    fixture.detectChanges();
    expect(c['problem']()).toBeNull();
    c['save']();
    const [only] = cart.items();
    expect(cart.items()).toHaveLength(1);
    expect(only.kind).toBe('rent');
    expect(only.quantity).toBe(3);
  });

  it('rejects a rental that starts today', () => {
    const c = protectedOf();
    c['mode'].set('rent');
    c['start'].set(todayLocal());
    c['end'].set(addDays(todayLocal(), 2));
    expect(c['problem']()?.key).toBe('cart.edit.tooEarly');
  });
});

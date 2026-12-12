import { Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Product } from '../../../core/models';
import { CompareService } from '../../../core/services/compare.service';
import { ToastService } from '../../../core/services/toast.service';
import { EquipmentProductCardComponent } from './equipment-product-card.component';

const product = {
  id: 'card-p1',
  name: 'Event lighting',
  images: [],
  companyId: 'owner1',
  categoryId: 'lighting',
  description: 'Lighting for an event',
  deposit: 10,
  deliveryCompanyIds: ['delivery1'],
  condition: 'Good',
  specifications: [],
  qrCode: 'lighting-card-p1',
  keywords: ['event'],
  createdAt: '2026-12-01T12:00:00Z',
  offerType: 'both',
  salePrice: 100,
  dailyPrice: 8,
  totalQuantity: 10,
  soldQuantity: 2,
  ratingCount: 0,
  ratingAvg: 0,
} as Product;
type Harness = {
  offers: Signal<('sale' | 'rent')[]>;
  selectedOffer: Signal<string>;
  price: Signal<{ amount?: number; unit: string } | null>;
  stock: Signal<number>;
  state: Signal<string>;
  error: Signal<boolean>;
  select(offer: 'sale' | 'rent'): void;
  order(): Promise<void>;
};
let closed: Subject<boolean>,
  open: ReturnType<typeof vi.fn>,
  close: ReturnType<typeof vi.fn>,
  toast: ReturnType<typeof vi.fn>;
beforeEach(() => {
  sessionStorage.removeItem('compare-products');
  closed = new Subject<boolean>();
  close = vi.fn();
  open = vi.fn(() => ({ afterClosed: () => closed.asObservable(), close }));
  toast = vi.fn();
  TestBed.configureTestingModule({
    imports: [EquipmentProductCardComponent],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: MatDialog, useValue: { open } },
      { provide: ToastService, useValue: { error: toast } },
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  sessionStorage.removeItem('compare-products');
  vi.restoreAllMocks();
});
function render(value = product) {
  const fixture = TestBed.createComponent(EquipmentProductCardComponent);
  fixture.componentRef.setInput('product', value);
  fixture.detectChanges();
  return {
    fixture,
    card: fixture.componentInstance as unknown as Harness,
    element: fixture.nativeElement as HTMLElement,
  };
}
describe('equipment product card', () => {
  it('switches catalog previews without changing the rental selection or opening an order', () => {
    const { fixture, card, element } = render({ ...product, images: ['one.jpg', 'two.jpg'] });
    fixture.componentRef.setInput('catalogView', true);
    fixture.componentRef.setInput('cover', 1);
    fixture.detectChanges();
    expect(element.querySelector('.photo-link img')?.getAttribute('src')).toBe('two.jpg');
    element.querySelectorAll<HTMLInputElement>('.rates input')[1].click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.gallery button')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.photo-link img')?.getAttribute('src')).toBe('one.jpg');
    expect(card.selectedOffer()).toBe('rent');
    expect(open).not.toHaveBeenCalled();
  });

  it('switches between real sale and rental prices and preserves selection on a catalog refresh', () => {
    const { fixture, card } = render();
    expect(card.price()?.amount).toBe(100);
    card.select('rent');
    expect(card.price()).toEqual({ amount: 8, unit: 'price.perDay' });
    fixture.componentRef.setInput('product', { ...product, dailyPrice: 9 });
    fixture.detectChanges();
    expect(card.selectedOffer()).toBe('rent');
    expect(card.price()?.amount).toBe(9);
  });
  it('supports weekly rental units and excludes invalid price options', () => {
    const { card } = render({ ...product, salePrice: NaN, dailyPrice: undefined, weeklyPrice: 50 });
    expect(card.offers()).toEqual(['rent']);
    expect(card.price()).toEqual({ amount: 50, unit: 'price.perWeek' });
  });
  it('disables ordering for sold-out or corrupt stock data', async () => {
    const { card, fixture, element } = render({ ...product, totalQuantity: 2, soldQuantity: 2 });
    expect((element.querySelector('.order-button') as HTMLButtonElement).disabled).toBe(true);
    await card.order();
    expect(open).not.toHaveBeenCalled();
    fixture.componentRef.setInput('product', { ...product, totalQuantity: NaN });
    fixture.detectChanges();
    expect(card.stock()).toBe(0);
  });
  it('uses the shared comparison limit and restores an unchecked box when full', () => {
    const { element } = render();
    const compare = TestBed.inject(CompareService);
    ['a', 'b', 'c', 'd'].forEach((id) => compare.toggle(id));
    const box = element.querySelector('.compare-box input') as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    expect(box.checked).toBe(false);
    expect(compare.has(product.id)).toBe(false);
    expect(toast).toHaveBeenCalledWith('compare.full', { max: 4 });
  });
  it('opens only one order dialog and confirms only a successful addition', async () => {
    const { card } = render();
    card.select('rent');
    await Promise.all([card.order(), card.order()]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][1].data).toEqual({ product, offer: 'rent' });
    closed.next(false);
    expect(card.state()).toBe('idle');
    closed = new Subject<boolean>();
    await card.order();
    closed.next(true);
    expect(card.state()).toBe('added');
    card.select('sale');
    expect(card.state()).toBe('idle');
  });
  it('keeps the action retryable if opening fails', async () => {
    const { card } = render();
    open.mockImplementationOnce(() => {
      throw new Error('Dialog unavailable');
    });
    await card.order();
    expect(card.error()).toBe(true);
    expect(card.state()).toBe('idle');
    await card.order();
    expect(card.error()).toBe(false);
  });
  it('closes a preview when navigation destroys its originating card', async () => {
    const { card, fixture } = render();
    await card.order();
    fixture.destroy();
    expect(close).toHaveBeenCalledWith(false);
    expect(closed.observed).toBe(false);
  });
});

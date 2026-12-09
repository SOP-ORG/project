import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PayPalCheckoutService } from '../../../core/services/paypal-checkout.service';
import { PayPalButtonComponent } from './paypal-button.component';

describe('PayPal local checkout', () => {
  const service = { config: vi.fn(), quote: vi.fn(), capture: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [PayPalButtonComponent],
      providers: [provideTranslateService(), { provide: PayPalCheckoutService, useValue: service }],
    });
  });
  function render() {
    const fixture = TestBed.createComponent(PayPalButtonComponent);
    fixture.componentRef.setInput('kind', 'order');
    fixture.componentRef.setInput('requestId', '1');
    fixture.detectChanges();
    return fixture;
  }
  it('shows missing credentials without loading the SDK or creating a payment', async () => {
    service.config.mockResolvedValue({ configured: false });
    const fixture = render();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('pay.paypalNotConfigured');
    expect(service.quote).not.toHaveBeenCalled();
    expect(document.querySelector('script[src*="paypal.com/sdk"]')).toBeNull();
    expect(service.capture).not.toHaveBeenCalled();
  });
  it('recovers an existing payment through capture verification without loading another checkout', async () => {
    service.config.mockResolvedValue({ configured: true });
    service.quote.mockResolvedValue({
      amountJod: '20.00',
      amountUsd: '28.20',
      usdRate: 1.41,
      count: 1,
      recoveryOrderId: 'PP-1',
    });
    service.capture.mockResolvedValue(undefined);
    const fixture = render();
    const complete = vi.fn();
    fixture.componentInstance.completed.subscribe(complete);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button')).not.toBeNull();
    });
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(service.capture).toHaveBeenCalledExactlyOnceWith('PP-1');
    expect(complete).toHaveBeenCalledTimes(1);
    expect(document.querySelector('script[src*="paypal.com/sdk"]')).toBeNull();
  });
  it('keeps recovery available and does not report success on failed verification', async () => {
    service.config.mockResolvedValue({ configured: true });
    service.quote.mockResolvedValue({ recoveryOrderId: 'PP-1' });
    service.capture.mockRejectedValue(new Error('PAYMENT_NOT_COMPLETED'));
    const fixture = render();
    const complete = vi.fn();
    fixture.componentInstance.completed.subscribe(complete);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button')).not.toBeNull();
    });
    (fixture.nativeElement.querySelector('button') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(complete).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('pay.paypalPending');
    expect(fixture.nativeElement.querySelector('button').disabled).toBe(false);
  });
});

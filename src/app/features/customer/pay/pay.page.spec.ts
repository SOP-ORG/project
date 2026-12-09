import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PayPage } from './pay.page';
import { AuthService } from '../../../core/services/auth.service';
import { PaymentService } from '../../../core/services/payment.service';
import { PayPalCheckoutService } from '../../../core/services/paypal-checkout.service';
import { RequestFlowService } from '../../../core/services/request-flow.service';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
} from '../../../core/services/api';

describe('payment route initialization', () => {
  const request = {
    id: '1',
    customerId: '11',
    status: 'AwaitingPayment',
    totalCost: 20,
    paymentDeadline: '2099-01-01',
  };
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PayPage],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AuthService, useValue: { currentUser: () => ({ id: '11' }) } },
        { provide: PaymentService, useValue: { methodsFor: () => ['Card', 'PayPal'] } },
        {
          provide: PayPalCheckoutService,
          useValue: { config: async () => ({ configured: false }) },
        },
        { provide: RequestFlowService, useValue: {} },
        { provide: BookingsApiService, useValue: { getById: () => of(request) } },
        { provide: OrdersApiService, useValue: {} },
        {
          provide: RentalsApiService,
          useValue: { getById: () => of({ ...request, status: 'Returned', amountDue: 5 }) },
        },
        { provide: ProductsApiService, useValue: { getById: () => of({ name: 'Microphone' }) } },
      ],
    });
  });
  it('uses initial payment when the router supplies an absent purpose as undefined', async () => {
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.componentRef.setInput('purpose', undefined);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.paypalNotConfigured');
    });
    expect(fixture.nativeElement.textContent).not.toContain('pay.notFound');
  });
  it('opens returned-rental dues without requiring a new contract signature', async () => {
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'rental');
    fixture.componentRef.setInput('id', '1');
    fixture.componentRef.setInput('purpose', 'due');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.paypalNotConfigured');
    });
    expect(fixture.nativeElement.querySelector('app-contract')).toBeNull();
  });
});

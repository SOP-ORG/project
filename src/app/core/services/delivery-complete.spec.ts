import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Delivery } from '../models';
import {
  DeliveriesApiService,
  NotificationsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  UsersApiService,
} from './api';
import { DeliveryService } from './delivery.service';
import { NotificationService } from './notification.service';
import { PaymentService } from './payment.service';
import { RequestFlowService } from './request-flow.service';

const task = {
  id: 'd6',
  purpose: 'delivery',
  kind: 'rental',
  status: 'OnTheWay',
  workerId: 'w1',
  customerId: 'c1',
  ownerId: 'o1',
  requestIds: ['r1', 'r2'],
  history: [],
  createdAt: '2030-01-01T00:00:00Z',
} as unknown as Delivery;

const proof = { setupDone: false, proofPhoto: 'p.jpg', companySignature: 'sig' };

describe('delivery handover after an interrupted attempt', () => {
  const markDelivered = vi.fn();
  const patch = vi.fn();

  beforeEach(() => {
    markDelivered.mockReset().mockReturnValue(of({}));
    patch.mockReset().mockImplementation((_id, body, check) => {
      check?.(task);
      return of({ ...task, ...body });
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: DeliveriesApiService, useValue: { getById: () => of(task), patch } },
        {
          provide: RentalsApiService,
          useValue: {
            // r1 سُلِّم في المحاولة السابقة، و r2 لم يُسلَّم بعد.
            getById: (id: string) => of({ id, status: id === 'r1' ? 'Delivered' : 'Confirmed' }),
          },
        },
        { provide: OrdersApiService, useValue: {} },
        { provide: UsersApiService, useValue: {} },
        { provide: ProductsApiService, useValue: {} },
        { provide: PaymentService, useValue: {} },
        { provide: RequestFlowService, useValue: { markDelivered } },
        { provide: NotificationService, useValue: { send: () => of({}) } },
      ],
    });
  });

  it('hands over only the requests not delivered yet, then closes the task', () => {
    let result: Delivery | undefined;
    TestBed.inject(DeliveryService)
      .complete('d6', 'w1', proof)
      .subscribe((d) => (result = d));
    expect(markDelivered).toHaveBeenCalledTimes(1);
    expect(markDelivered.mock.calls[0][1]).toBe('r2');
    expect(result?.status).toBe('Delivered');
  });
});

describe('notifications never fail the action that triggered them', () => {
  it('returns a local notification when saving it fails (e.g. MockAPI is full)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: NotificationsApiService,
          useValue: { create: () => throwError(() => ({ status: 400 })) },
        },
        { provide: UsersApiService, useValue: {} },
      ],
    });
    let done = false;
    TestBed.inject(NotificationService)
      .send('c1', 'Delivered', '/me/rentals')
      .subscribe({ next: () => (done = true) });
    expect(done).toBe(true);
    warn.mockRestore();
  });
});

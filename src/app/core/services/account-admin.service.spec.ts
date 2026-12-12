import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { User } from '../models';
import { FlowError } from '../utils/request.utils';
import { AccountAdminService } from './account-admin.service';
import { BookingsApiService, OrdersApiService, RentalsApiService, UsersApiService } from './api';
import { NotificationService } from './notification.service';

const company = {
  id: 'c1',
  role: 'Company',
  status: 'Approved',
  email: 'c@example.com',
  fullName: 'Old',
  phone: '0790000000',
  addresses: [],
  wishlist: [{ itemType: 'product', itemId: 'p1' }],
  business: {
    name: 'Old Co',
    logoUrl: 'logo.png',
    description: 'd',
    city: 'عمّان',
    location: 'x',
    coveredAreas: ['amman'],
    gallery: [],
  },
} as unknown as User;

function setup(server: User) {
  const written: User[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: UsersApiService,
        useValue: {
          getById: () => of(server),
          update: (u: User) => {
            written.push(u);
            return of(u);
          },
        },
      },
      { provide: OrdersApiService, useValue: {} },
      { provide: RentalsApiService, useValue: {} },
      { provide: BookingsApiService, useValue: {} },
      { provide: NotificationService, useValue: {} },
    ],
  });
  return { svc: TestBed.inject(AccountAdminService), written };
}

const edit = {
  fullName: '  New Name ',
  phone: ' 0791111111 ',
  business: {
    name: ' New Co ',
    description: 'desc',
    city: 'إربد',
    location: 'street',
    website: '',
  },
};

describe('AccountAdminService.updateDetails', () => {
  it('writes trimmed fields and keeps everything else from the server copy', async () => {
    const { svc, written } = setup(company);
    const u = await firstValueFrom(svc.updateDetails('c1', edit));
    expect(u.fullName).toBe('New Name');
    expect(u.phone).toBe('0791111111');
    expect(u.business?.name).toBe('New Co');
    expect(u.business?.city).toBe('إربد');
    expect(u.business?.website).toBeUndefined();
    // untouched fields survive the full-record write
    expect(u.email).toBe('c@example.com');
    expect(u.role).toBe('Company');
    expect(u.business?.logoUrl).toBe('logo.png');
    expect(u.business?.coveredAreas).toEqual(['amman']);
    expect(u.wishlist).toEqual(company.wishlist);
    expect(written.length).toBe(1);
  });

  it('rejects an invalid phone or empty name without writing', async () => {
    const { svc, written } = setup(company);
    await expect(
      firstValueFrom(svc.updateDetails('c1', { ...edit, phone: 'abc' })),
    ).rejects.toEqual(new FlowError('INVALID_ACCOUNT'));
    await expect(
      firstValueFrom(svc.updateDetails('c1', { ...edit, fullName: '   ' })),
    ).rejects.toBeInstanceOf(FlowError);
    await expect(
      firstValueFrom(
        svc.updateDetails('c1', { ...edit, business: { ...edit.business, name: ' ' } }),
      ),
    ).rejects.toEqual(new FlowError('INVALID_ACCOUNT'));
    expect(written.length).toBe(0);
  });

  it('refuses to edit an admin account', async () => {
    const { svc, written } = setup({ ...company, role: 'Admin', business: undefined } as User);
    await expect(
      firstValueFrom(svc.updateDetails('c1', { fullName: 'x', phone: '0790000000' })),
    ).rejects.toEqual(new FlowError('ADMIN_PROTECTED'));
    expect(written.length).toBe(0);
  });

  it('ignores business fields for an account without a business profile', async () => {
    const customer = { ...company, role: 'Customer', business: undefined } as User;
    const { svc } = setup(customer);
    const u = await firstValueFrom(svc.updateDetails('c1', edit));
    expect(u.business).toBeUndefined();
  });
});

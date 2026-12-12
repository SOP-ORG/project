import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { User } from '../../../core/models';
import { AccountAdminService, AccountEdit } from '../../../core/services/account-admin.service';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ReviewsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { UserDetailPage } from './user-detail.page';

const company = {
  id: 'c1',
  role: 'Company',
  status: 'Approved',
  email: 'c@example.com',
  fullName: 'Owner Name',
  phone: '0790000000',
  password: 'secret-value',
  addresses: [],
  wishlist: [],
  createdAt: '2026-01-01T00:00:00Z',
  business: {
    name: 'Test Co',
    description: 'desc',
    city: 'عمّان',
    location: 'x',
    coveredAreas: [],
    gallery: [],
  },
} as unknown as User;

function setup(user: User, meId = 'admin1') {
  const edits: [string, AccountEdit][] = [];
  const list = (n: number) => () => of(Array.from({ length: n }, (_, i) => ({ id: String(i) })));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { currentUser: () => ({ id: meId }) } },
      { provide: UsersApiService, useValue: { getById: () => of(user) } },
      { provide: OrdersApiService, useValue: { getAll: list(4) } },
      { provide: RentalsApiService, useValue: { getAll: list(2) } },
      { provide: BookingsApiService, useValue: { getAll: list(1) } },
      { provide: ProductsApiService, useValue: { getAll: list(7) } },
      { provide: ServicesApiService, useValue: { getAll: list(0) } },
      { provide: ReviewsApiService, useValue: { getAll: list(3) } },
      {
        provide: AccountAdminService,
        useValue: {
          updateDetails: (id: string, e: AccountEdit) => {
            edits.push([id, e]);
            return of({ ...user, fullName: e.fullName.trim() });
          },
        },
      },
      { provide: MatDialog, useValue: {} },
      { provide: ToastService, useValue: { success: () => {}, error: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(UserDetailPage);
  fixture.componentRef.setInput('id', user.id);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, edits };
}

describe('UserDetailPage', () => {
  it('shows the account, company activity and never the password', () => {
    const { el } = setup(company);
    expect(el.querySelector('h1')?.textContent).toContain('Owner Name');
    const stats = [...el.querySelectorAll('.stat b')].map((b) => b.textContent);
    expect(stats).toEqual(['7', '4', '2']);
    expect(el.querySelector('a[href="/businesses/c1"]')).not.toBeNull();
    expect(el.textContent).not.toContain('secret-value');
  });

  it('saves edited name and business fields', async () => {
    const { fixture, el, edits } = setup(company);
    const name = el.querySelector<HTMLInputElement>('input[formcontrolname="fullName"]')!;
    name.value = 'New Name';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    expect(edits.length).toBe(1);
    expect(edits[0][0]).toBe('c1');
    expect(edits[0][1].fullName).toBe('New Name');
    expect(edits[0][1].business?.name).toBe('Test Co');
  });

  it('keeps admin accounts read-only', () => {
    const admin = { ...company, id: 'a2', role: 'Admin', business: undefined } as User;
    const { el } = setup(admin);
    expect(el.querySelector('button[type="submit"]')).toBeNull();
    expect(el.querySelector<HTMLInputElement>('input[formcontrolname="fullName"]')!.disabled).toBe(
      true,
    );
    expect(el.querySelector('.hero-actions button')).toBeNull();
  });
});

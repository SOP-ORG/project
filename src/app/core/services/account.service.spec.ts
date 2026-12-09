import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { User } from '../models';
import { AccountService } from './account.service';
import { AuthService } from './auth.service';

const base = {
  id: 'u1',
  fullName: 'A',
  wishlist: [{ itemType: 'service', itemId: 's1' }],
  addresses: [],
} as unknown as User;

function setup() {
  const set: User[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: { setCurrentUser: (u: User) => set.push(u) } },
    ],
  });
  return {
    account: TestBed.inject(AccountService),
    http: TestBed.inject(HttpTestingController),
    set,
  };
}

describe('AccountService', () => {
  it('toggleWishlist computes from the server copy, not the stale local user', async () => {
    const { account, http, set } = setup();
    const stale = { ...base, wishlist: [] } as User;
    const done = firstValueFrom(
      account.toggleWishlist(stale, { itemType: 'product', itemId: 'p1' }),
    );
    const url = `${environment.api.users}/u1`;
    http.expectOne({ method: 'GET', url }).flush(base);
    const put = http.expectOne({ method: 'PUT', url });
    // the service s1 added elsewhere is kept
    expect(put.request.body.wishlist).toEqual([
      { itemType: 'service', itemId: 's1' },
      { itemType: 'product', itemId: 'p1' },
    ]);
    put.flush(put.request.body);
    await done;
    expect(set).toHaveLength(1);
    http.verify();
  });

  it('deleteAddress removes only the given id', async () => {
    const { account, http } = setup();
    const server = {
      ...base,
      addresses: [
        { id: 'a', label: 'H', city: 'C', street: 'S' },
        { id: 'b', label: 'H2', city: 'C', street: 'S' },
      ],
    };
    const done = firstValueFrom(account.deleteAddress(base, 'a'));
    const url = `${environment.api.users}/u1`;
    http.expectOne({ method: 'GET', url }).flush(server);
    const put = http.expectOne({ method: 'PUT', url });
    expect(put.request.body.addresses.map((a: { id: string }) => a.id)).toEqual(['b']);
    put.flush(put.request.body);
    await done;
  });
});

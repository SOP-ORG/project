import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { BaseApiService, filterExact } from './base-api.service';

interface Item {
  id: string;
  productId: string;
  name: string;
  qty: number;
}

@Injectable({ providedIn: 'root' })
class ItemsApi extends BaseApiService<Item> {
  protected readonly url = 'https://api.test/items';
}

describe('BaseApiService [ملحق §13]', () => {
  let api: ItemsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ItemsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('filterExact drops MockAPI "contains" matches', () => {
    const items = [
      { id: '1', productId: '1' },
      { id: '2', productId: '10' },
      { id: '3', productId: '11' },
    ];
    expect(filterExact(items, { productId: '1' })).toEqual([{ id: '1', productId: '1' }]);
  });

  it('getAll turns a MockAPI 404 into an empty list', async () => {
    const result = firstValueFrom(api.getAll({ productId: '1' }));
    http
      .expectOne((r) => r.url === 'https://api.test/items')
      .flush('Not found', { status: 404, statusText: 'Not Found' });
    expect(await result).toEqual([]);
  });

  it('getAll re-filters exactly', async () => {
    const result = firstValueFrom(api.getAll({ productId: '1' }));
    http
      .expectOne((r) => r.url === 'https://api.test/items')
      .flush([
        { id: '1', productId: '1', name: 'a', qty: 1 },
        { id: '2', productId: '10', name: 'b', qty: 1 },
      ]);
    expect((await result).map((i) => i.id)).toEqual(['1']);
  });

  it('patch reads the current record, merges, then PUTs the full record', async () => {
    const result = firstValueFrom(api.patch('7', { qty: 3 }));
    http
      .expectOne({ method: 'GET', url: 'https://api.test/items/7' })
      .flush({ id: '7', productId: '1', name: 'chair', qty: 1 });
    const put = http.expectOne({ method: 'PUT', url: 'https://api.test/items/7' });
    expect(put.request.body).toEqual({ id: '7', productId: '1', name: 'chair', qty: 3 });
    put.flush(put.request.body);
    expect((await result).qty).toBe(3);
  });

  it('patch stops before writing when check throws', async () => {
    const result = firstValueFrom(
      api.patch('7', { qty: 3 }, (current) => {
        if (current.qty === 0) throw new Error('stale');
      }),
    );
    http
      .expectOne({ method: 'GET', url: 'https://api.test/items/7' })
      .flush({ id: '7', productId: '1', name: 'chair', qty: 0 });
    await expect(result).rejects.toThrow('stale');
    http.expectNone({ method: 'PUT' });
  });
});

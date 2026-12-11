import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { OrdersApiService, RentalsApiService } from '../../core/services/api';
import { CatalogService } from '../../core/services/catalog.service';
import { AvailabilityPage } from './availability.page';

describe('Availability assistant inventory failures', () => {
  it('does not treat unavailable reservation data as empty inventory', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: TranslateService, useValue: {} },
        { provide: AiFeaturesService, useValue: {} },
        {
          provide: CatalogService,
          useValue: { products: () => of({ items: [], categories: [], owners: new Map() }) },
        },
        {
          provide: RentalsApiService,
          useValue: { getAll: () => throwError(() => new Error('offline')) },
        },
        { provide: OrdersApiService, useValue: { getAll: () => of([]) } },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new AvailabilityPage()) as unknown as {
      ngOnInit(): void;
      data: () => unknown;
      plan: () => unknown;
      error: () => string;
    };
    c.ngOnInit();
    expect(c.data()).toBeNull();
    expect(c.plan()).toBeNull();
    expect(c.error()).toBe('ai.availability.loadFailed');
  });
});

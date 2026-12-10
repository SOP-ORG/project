import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiOwnerService } from './ai-owner.service';
import { AiService } from './ai.service';
import { LanguageService } from './language.service';
import { advisePrice } from '../utils/ai-pricing.utils';

function setup(reply: unknown) {
  const calls: { system: string; user: string; images?: string[] }[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AiService,
        useValue: {
          ask: (system: string, user: string, _schema: object, images?: string[]) => {
            calls.push({ system, user, images });
            return of(reply);
          },
        },
      },
      { provide: LanguageService, useValue: { lang: () => 'ar' } },
    ],
  });
  return { service: TestBed.inject(AiOwnerService), calls };
}
describe('owner AI boundaries', () => {
  it('sends the original image to vision without accepting newness or financial deductions', async () => {
    const { service, calls } = setup({
      condition: 'New',
      confidence: 'high',
      summary: 'Visible chair',
      defects: ['Scratch'],
      deduction: 500,
    });
    const r = await firstValueFrom(service.conditionDraft('ORIGINAL'));
    expect(calls[0].images).toEqual(['ORIGINAL']);
    expect(calls[0].system).toContain('Arabic');
    expect(r.condition).toBeNull();
    expect(r).not.toHaveProperty('deduction');
  });
  it('rejects fabricated package IDs and calculates prices from the owner catalogue', async () => {
    const { service, calls } = setup({
      name: 'Package',
      items: [
        { itemId: 'mine', quantity: 30, unitPrice: 1 },
        { itemId: 'foreign', quantity: 1 },
      ],
      price: 1,
    });
    const r = await firstValueFrom(
      service.packageDraft('Wedding', 20, '', [
        { itemId: 'mine', itemType: 'product', name: 'Chair', unitPrice: 5, quantityLimit: 20 },
      ]),
    );
    expect(r.price).toBe(100);
    expect(r.items).toHaveLength(1);
    expect(calls[0].user).toContain('mine');
  });
  it('does not explain seasonality or demand that the data cannot support', async () => {
    const { service } = setup({
      reasons: ['seasonality', 'demand', 'market', 'limitedData', 'invented'],
    });
    const r = await firstValueFrom(
      service.pricingReasons(advisePrice([10], 10, [], null, '2026-12-10')!),
    );
    expect(r).toEqual(['market', 'limitedData']);
  });
});

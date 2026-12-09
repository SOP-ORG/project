import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiService } from './ai.service';
import { AiFeaturesService, categoryList } from './ai-features.service';
import { LanguageService } from './language.service';

function setup(reply: unknown) {
  const calls: { system: string; user: string; schema: object; images?: string[] }[] = [];
  const ai = {
    ask: (system: string, user: string, schema: object, images?: string[]): Observable<unknown> => {
      calls.push({ system, user, schema, images });
      return of(reply);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AiService, useValue: ai },
      { provide: LanguageService, useValue: { lang: () => 'ar' } },
    ],
  });
  return { features: TestBed.inject(AiFeaturesService), calls };
}

const booking = { date: '2027-01-10', startTime: '18:00', endTime: '22:00', guests: 50 };

describe('AiFeaturesService', () => {
  it('sellerDraft passes a product image to the vision model and only accepts known categories', async () => {
    const { features, calls } = setup({
      name: 'Chair',
      description: 'Visible chair',
      keywords: ['chair'],
      categoryId: 'fake',
      specifications: [],
    });
    const result = await firstValueFrom(features.sellerDraft('', '', [], 'BASE64'));
    expect(calls[0].images).toEqual(['BASE64']);
    expect(result.name).toBe('Chair');
    expect(result.categoryId).toBeNull();
  });
  it('categoryList lists id and both names', () => {
    expect(categoryList([{ id: '1', nameEn: 'Chairs', nameAr: 'كراسي' } as never])).toBe(
      '1: Chairs / كراسي',
    );
  });

  it('chatIntent keeps a valid ExtendDuration and drops null params', async () => {
    const { features, calls } = setup({
      intent: 'ExtendDuration',
      hours: 2,
      guests: null,
      date: null,
    });
    const s = await firstValueFrom(features.chatIntent('بدي ساعتين زيادة', booking, '2027-01-01'));
    expect(s).toEqual({ intent: 'ExtendDuration', params: { hours: 2 } });
    expect(calls[0].system).toContain('Today is 2027-01-01');
    expect(calls[0].system).toContain('50 guests');
  });

  it('chatIntent turns invalid values into None (past date, bad hours)', async () => {
    const past = setup({ intent: 'ChangeDate', hours: null, guests: null, date: '2026-12-01' });
    expect(
      (await firstValueFrom(past.features.chatIntent('x', booking, '2027-01-01'))).intent,
    ).toBe('None');
    TestBed.resetTestingModule();
    const bad = setup({ intent: 'ExtendDuration', hours: 0.3, guests: null, date: null });
    expect((await firstValueFrom(bad.features.chatIntent('x', booking, '2027-01-01'))).intent).toBe(
      'None',
    );
  });

  it('shoppingIntent sends the categories and normalizes the reply', async () => {
    const { features, calls } = setup({
      reply: 'ok',
      categoryIds: ['ghost'],
      keywords: ['كراسي'],
      maxPrice: null,
      offer: 'rent',
      quantity: null,
    });
    const cats = [{ id: 'c1', nameEn: 'Chairs', nameAr: 'كراسي' } as never];
    const intent = await firstValueFrom(features.shoppingIntent('chairs', cats));
    expect(calls[0].system).toContain('c1: Chairs / كراسي');
    expect(calls[0].system).toContain('Arabic');
    expect(intent.categoryIds).toEqual(['c1']);
    expect(intent.offer).toBe('rent');
  });

  it('scheduleDraft builds the skeleton in code and asks the model only for titles', async () => {
    const { features, calls } = setup({ titles: ['Intro to AI', 'Hands-on', 'Q&A'] });
    const out = await firstValueFrom(
      features.scheduleDraft(
        { start: '09:00', end: '12:00', sessions: 3, breaks: 1, speakers: ['Sara'] },
        { name: 'Summit', type: 'Conference', attendees: 80 },
      ),
    );
    expect(out[0].start).toBe('09:00');
    expect(out[out.length - 1].end).toBe('12:00');
    expect(out.filter((i) => i.speaker === 'Sara')).toHaveLength(3);
    expect(out.map((i) => i.title)).toEqual(
      expect.arrayContaining(['Intro to AI', 'Hands-on', 'Q&A']),
    );
    expect(calls[0].system).toContain('exactly 3 short session titles');
    expect(calls[0].user).toContain('Summit');
    expect(calls[0].user).toContain('speaker: Sara');
  });

  it('scheduleDraft fails with badResponse when the request cannot fit', async () => {
    const { features, calls } = setup({ titles: [] });
    await expect(
      firstValueFrom(
        features.scheduleDraft(
          { start: '09:00', end: '09:20', sessions: 3, breaks: 0, speakers: [] },
          { name: 'x', type: 'y', attendees: 1 },
        ),
      ),
    ).rejects.toMatchObject({ code: 'badResponse' });
    expect(calls).toHaveLength(0);
  });

  it('assistantMode returns support when the model says so', async () => {
    const { features } = setup({ mode: 'support' });
    expect(await firstValueFrom(features.assistantMode('where is my order'))).toBe('support');
  });

  it('assistantMode falls back to shop for anything else', async () => {
    const { features } = setup({ mode: 'weird' });
    expect(await firstValueFrom(features.assistantMode('x'))).toBe('shop');
  });

  it('supportTopics validates the model output and lists topics in the prompt', async () => {
    const { features, calls } = setup({ topics: ['cancellation', 'made-up'] });
    expect(await firstValueFrom(features.supportTopics('can I cancel?'))).toEqual(['cancellation']);
    expect(calls[0].system).toContain('cancellation:');
  });

  it('supportTopics falls back to other when nothing valid comes back', async () => {
    const { features } = setup({ topics: [] });
    expect(await firstValueFrom(features.supportTopics('hi'))).toEqual(['other']);
  });

  it('availabilityRequest normalizes the model output and drops past dates', async () => {
    const cats = [{ id: '1', nameEn: 'Chairs', nameAr: 'كراسي' }] as never[];
    const { features, calls } = setup({
      keywords: ['Chair', 'x1'],
      categoryIds: ['1', '99'],
      mode: 'rent',
      quantity: 100,
      start: '2020-01-01',
      end: '2020-01-02',
    });
    const r = await firstValueFrom(features.availabilityRequest('100 chairs', cats, '2027-01-05'));
    expect(r.keywords).toEqual(['chair']);
    expect(r.categoryIds).toEqual(['1']);
    expect(r.quantity).toBe(100);
    expect(r.start).toBeNull();
    expect(calls[0].system).toContain('Today is 2027-01-05');
  });
});

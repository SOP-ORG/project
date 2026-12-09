import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiService } from './ai.service';
import { AiFeaturesService, categoryList } from './ai-features.service';
import { LanguageService } from './language.service';

function setup(reply: unknown) {
  const calls: { system: string; user: string; schema: object }[] = [];
  const ai = {
    ask: (system: string, user: string, schema: object): Observable<unknown> => {
      calls.push({ system, user, schema });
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

  it('scheduleDraft sends the window and speakers, and cleans the reply', async () => {
    const { features, calls } = setup({
      items: [
        { start: '09:00', end: '10:00', title: 'Opening', speaker: null },
        { start: '10:00', end: '11:30', title: 'Session 1', speaker: 'Sara' },
        { start: '11:00', end: '12:00', title: 'Overlap', speaker: 'Made Up' },
      ],
    });
    const out = await firstValueFrom(
      features.scheduleDraft(
        { start: '09:00', end: '12:00', sessions: 2, breaks: 1, speakers: ['Sara'] },
        { name: 'Summit', type: 'Conference', attendees: 80 },
      ),
    );
    expect(out).toEqual([
      { start: '09:00', end: '10:00', title: 'Opening' },
      { start: '10:00', end: '11:30', title: 'Session 1', speaker: 'Sara' },
      { start: '11:30', end: '12:00', title: 'Overlap' },
    ]);
    expect(calls[0].system).toContain('exactly 2 main sessions');
    expect(calls[0].system).toContain('Sara');
    expect(calls[0].user).toContain('Summit');
  });
});

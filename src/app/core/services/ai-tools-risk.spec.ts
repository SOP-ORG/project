import { TestBed } from '@angular/core/testing';
import { firstValueFrom, Observable, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { AiService } from './ai.service';
import { AiToolsService, outputLangFor } from './ai-tools.service';
import { LanguageService } from './language.service';

function setup(reply: unknown) {
  const calls: { system: string; user: string }[] = [];
  const ai = {
    ask: (system: string, user: string): Observable<unknown> => {
      calls.push({ system, user });
      return of(reply);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AiService, useValue: ai },
      { provide: LanguageService, useValue: { lang: () => 'en' } },
    ],
  });
  return { tools: TestBed.inject(AiToolsService), calls };
}

describe('AiToolsService.riskPlans', () => {
  it('keeps plans only for known risk ids and trims the extras', async () => {
    const { tools, calls } = setup({
      plans: [
        { id: 'R1', steps: [' Call the supplier ', '', 'Book a backup'] },
        { id: 'R9', steps: ['invented'] },
        { id: 'R1', steps: ['duplicate'] },
        { id: 'R2', steps: [] },
      ],
      extra: [
        { risk: 'Power cut', plan: 'Rent a generator' },
        { risk: '', plan: 'x' },
        { risk: 'a', plan: 'b' },
        { risk: 'c', plan: 'd' },
      ],
    });
    const out = await firstValueFrom(
      tools.riskPlans('Event: Wedding', ['R1 [high] ...', 'R2 [low] ...'], ['R1', 'R2']),
    );
    expect([...out.plans]).toEqual([['R1', ['Call the supplier', 'Book a backup']]]);
    expect(out.extra).toEqual([
      { risk: 'Power cut', plan: 'Rent a generator' },
      { risk: 'a', plan: 'b' },
    ]);
    expect(calls[0].user).toContain('R1 [high]');
    expect(calls[0].system).toContain('do not change them');
  });

  it('survives an empty reply', async () => {
    const { tools } = setup({});
    const out = await firstValueFrom(tools.riskPlans('ctx', [], []));
    expect(out.plans.size).toBe(0);
    expect(out.extra).toEqual([]);
  });
});

describe('outputLangFor', () => {
  it('follows Arabic customer input even when the interface is English', () => {
    expect(outputLangFor('حفلة تخرج في حديقة بعمان', 'English')).toBe('Arabic');
    expect(outputLangFor('Graduation party in Amman', 'English')).toBe('English');
  });
});

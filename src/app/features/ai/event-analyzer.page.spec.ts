import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { describe, expect, it } from 'vitest';
import { EventPlan } from '../../core/models';
import { AiToolsService, EventAnalysis } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CategoriesApiService } from '../../core/services/api';
import { CatalogService } from '../../core/services/catalog.service';
import { LanguageService } from '../../core/services/language.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { EventAnalyzerPage } from './event-analyzer.page';

describe('Event analyzer request isolation', () => {
  it('cancels an old event analysis when selecting another event', () => {
    const reply = new Subject<EventAnalysis>();
    TestBed.configureTestingModule({
      providers: [
        { provide: AiToolsService, useValue: { eventAnalysis: () => reply } },
        { provide: AuthService, useValue: {} },
        { provide: CategoriesApiService, useValue: {} },
        { provide: CatalogService, useValue: {} },
        { provide: ToastService, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: LanguageService, useValue: { lang: () => 'ar' } },
        { provide: EventPlanningService, useValue: { requestsOf: () => of([]) } },
      ],
    });
    const c = TestBed.runInInjectionContext(() => new EventAnalyzerPage()) as unknown as {
      events: { set(v: EventPlan[]): void };
      select(id: string): void;
      analyze(): void;
      busy: () => boolean;
      result: () => unknown;
    };
    const e = {
      id: 'first',
      type: 'Conference',
      attendees: 20,
      date: '2026-12-20',
      budget: 1000,
      location: 'Amman',
      requirements: [],
      tasks: [],
    } as unknown as EventPlan;
    c.events.set([e, { ...e, id: 'second' }]);
    c.select('first');
    c.analyze();
    expect(c.busy()).toBe(true);
    c.select('second');
    reply.next({
      feasibility: 'good',
      summary: 'Old event',
      risks: [],
      suggestions: [],
      sustainability: [],
      greenKeywords: [],
    });
    expect(c.busy()).toBe(false);
    expect(c.result()).toBeNull();
  });
});

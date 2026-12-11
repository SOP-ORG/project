import {
  detectGuests,
  detectOccasion,
  detectStyle,
  isConfirm,
  isDecline,
  isUnsure,
  rfqDescription,
} from './ai-plan.utils';
import { styleOrder } from './ai-shopping.utils';
import { attentionCount, bestMatches, buildBriefing, matchCommand, matchConfirm, missingNames, openRfqCount, workloadFrom, pluralKey, requestTiming, speechParts, spokenText } from './secretary.utils';
import { needLabel } from '../../shared/components/ai-assistant/ai-assistant.widget';
import { ratingStats } from '../../shared/components/review-digest/review-digest.component';
import { Product } from '../models';

describe('ai-plan utils', () => {
  it('recognizes «not sure» in Arabic and English', () => {
    expect(isUnsure('انا مش عارف شو بدي')).toBe(true);
    expect(isUnsure('مش عارف شو بدي، ساعدني أرتب مناسبتي')).toBe(true);
    expect(isUnsure("I'm not sure what I need")).toBe(true);
    expect(isUnsure('بدي كراسي')).toBe(false);
  });

  it('detects occasions including condolences and the chip labels', () => {
    expect(detectOccasion('عرس 💍')).toBe('wedding');
    expect(detectOccasion('بيت عزاء لجدي الله يرحمه')).toBe('funeral');
    expect(detectOccasion('حفلة تخرج')).toBe('graduation');
    expect(detectOccasion('Birthday party')).toBe('birthday');
  });

  it('detects the event priority', () => {
    expect(detectStyle('💰 اقتصادي')).toBe('economy');
    expect(detectStyle('✨ أنيق')).toBe('elegant');
    expect(detectStyle('بدي اشي فخم')).toBe('luxury');
    expect(detectStyle('عادي')).toBeNull();
  });

  it('reads guest counts without false matches', () => {
    expect(detectGuests('50 ضيف')).toBe(50);
    expect(detectGuests('حوالي ١٢٠')).toBe(120);
    expect(detectGuests('مية')).toBe(100);
    expect(detectGuests('حفلة الفرح')).toBeNull();
    expect(detectGuests('عيد ميلاد ابني الـ5', true)).toBeNull();
    expect(detectGuests('عرس لـ 200 شخص', true)).toBe(200);
    expect(detectGuests('wedding for 80 guests', true)).toBe(80);
  });

  it('confirms and declines short replies only', () => {
    expect(isConfirm('اوكي')).toBe(true);
    expect(isConfirm('موافق ابعثه')).toBe(true);
    expect(isConfirm('OK!')).toBe(true);
    expect(isConfirm('اوكي بس بدي اغير التاريخ والميزانية وعدد الضيوف كمان')).toBe(false);
    expect(isDecline('لا شكرا')).toBe(true);
  });

  it('writes the RFQ description from the plan', () => {
    const t = (k: string, p?: Record<string, unknown>) => `${k}${p ? JSON.stringify(p) : ''}`;
    const d = rfqDescription(
      { step: 'done', occasion: 'wedding', guests: 150, style: 'luxury', budget: 3000 },
      ['كراسي', 'إضاءة'],
      t,
    );
    expect(d).toContain('"n":150');
    expect(d).toContain('كراسي');
    expect(d).toContain('3000');
  });
});

describe('style ordering', () => {
  const p = (name: string, price: number) => ({ name, salePrice: price, rentPricePerDay: price }) as unknown as Product;
  it('puts cheap first for economy and expensive first for luxury', () => {
    const cheap = p('chair', 2);
    const pricey = p('chair', 20);
    expect(styleOrder(cheap, pricey, { style: 'economy' } as never)).toBeLessThan(0);
    expect(styleOrder(cheap, pricey, { style: 'luxury' } as never)).toBeGreaterThan(0);
    expect(styleOrder(cheap, pricey, {} as never)).toBe(0);
  });
});

describe('secretary', () => {
  it('builds a briefing with work and a since-last comparison', () => {
    const lines = buildBriefing({
      role: 'Company',
      name: 'Rama',
      hour: 9,
      pending: 4,
      active: 2,
      openRfqs: 3,
      unread: 1,
      previous: { pending: 1, at: '' },
    });
    const keys = lines.map((l) => l.key);
    expect(keys[0]).toBe('secretary.greet.morning');
    expect(keys).toContain('secretary.sinceMore');
    expect(lines.find((l) => l.key === 'secretary.pending')?.link).toBe('/company/orders');
    expect(lines.find((l) => l.key === 'secretary.rfqs')?.link).toBe('/company/rfqs');
    expect(keys.at(-1)).toBe('secretary.outroWork');
  });

  it('reports a free day for an admin with nothing waiting', () => {
    const keys = buildBriefing({ role: 'Admin', name: 'A', hour: 20, pending: 0, active: 0, unread: 0 }).map(
      (l) => l.key,
    );
    expect(keys).toEqual(['secretary.greet.evening', 'secretary.outroFree']);
  });

  it('matches voice commands to sidebar pages', () => {
    const links = [
      { path: '/company/orders', label: 'الطلبات' },
      { path: '/company/rfqs', label: 'طلبات عروض الأسعار' },
    ];
    expect(matchCommand('افتح الطلبات', links)).toEqual({ kind: 'go', path: '/company/orders' });
    expect(matchCommand('وديني على عروض الأسعار', links)).toEqual({ kind: 'go', path: '/company/rfqs' });
    expect(matchCommand('شو عندي اليوم؟', links)).toEqual({ kind: 'brief' });
    expect(matchCommand('blah', links)).toBeNull();
  });

  it('understands small talk and stop commands in both languages', () => {
    expect(matchCommand('شكراً إلك', [])).toEqual({ kind: 'thanks' });
    expect(matchCommand('Thank you', [])).toEqual({ kind: 'thanks' });
    expect(matchCommand('اسكتي', [])).toEqual({ kind: 'stop' });
    expect(matchCommand('stop', [])).toEqual({ kind: 'stop' });
    expect(matchCommand('شو بتقدري تعملي', [])).toEqual({ kind: 'help' });
    expect(matchCommand('مرحبا', [])).toEqual({ kind: 'hello' });
    expect(matchCommand('what is new', [])).toEqual({ kind: 'brief' });
  });

  it('understands natural requests through page aliases', () => {
    const pages = [
      { path: '/company/orders', label: 'الطلبات', aliases: 'طلبات طلبيات مشتريات orders' },
      { path: '/company/reports', label: 'التقارير', aliases: 'تقارير تقرير reports analytics' },
    ];
    expect(matchCommand('بدي أشوف تقريري الشهري', pages)).toEqual({ kind: 'go', path: '/company/reports' });
    expect(matchCommand('show me my analytics', pages)).toEqual({ kind: 'go', path: '/company/reports' });
  });

  it('uses the right Arabic plural form instead of «1 طلبات»', () => {
    expect(pluralKey('secretary.pending', 1, 'ar')).toBe('secretary.plural.pending.one');
    expect(pluralKey('secretary.pending', 2, 'ar')).toBe('secretary.plural.pending.two');
    expect(pluralKey('secretary.pending', 5, 'ar')).toBe('secretary.plural.pending.few');
    expect(pluralKey('secretary.pending', 12, 'ar')).toBe('secretary.plural.pending.many');
    expect(pluralKey('secretary.pending', 100, 'ar')).toBe('secretary.plural.pending.other');
    expect(pluralKey('secretary.pending', 1, 'en')).toBe('secretary.plural.pending.one');
    expect(pluralKey('secretary.pending', 3, 'en')).toBe('secretary.plural.pending.other');
  });

  it('puts what is late and urgent first, and counts what needs attention', () => {
    const d = { role: 'Company' as const, name: 'A', hour: 10, pending: 3, active: 1, unread: 2, oldestPendingDays: 4, startsSoon: 2, endsSoon: 1, openRfqs: 1 };
    const keys = buildBriefing(d).map((l) => l.key);
    expect(keys.slice(0, 4)).toEqual(['secretary.greet.morning', 'secretary.pending', 'secretary.oldest', 'secretary.startsSoon']);
    expect(keys.indexOf('secretary.active')).toBeGreaterThan(keys.indexOf('secretary.rfqs'));
    expect(attentionCount(d)).toBe(6);
  });

  it('finds the oldest waiting request and what starts or ends soon', () => {
    const now = new Date(2026, 11, 11, 10, 0);
    const t = requestTiming(
      [
        { status: 'Pending', createdAt: '2026-12-07T09:00:00' },
        { status: 'Pending', createdAt: '2026-12-10T09:00:00' },
        { status: 'Confirmed', startDate: '2026-12-12', endDate: '2026-12-15' },
        { status: 'Delivered', startDate: '2026-12-09', endDate: '2026-12-11' },
        { status: 'Confirmed', date: '2026-12-20' },
        { status: 'Completed', endDate: '2026-12-11' },
      ],
      now,
    );
    expect(t).toEqual({ oldestPendingDays: 4, startsSoon: 1, endsSoon: 1 });
  });

  it('reads yes and no answers to a confirmation question', () => {
    expect(matchConfirm('نعم احذفه')).toBe('yes');
    expect(matchConfirm('أكيد')).toBe('yes');
    expect(matchConfirm('yes please')).toBe('yes');
    expect(matchConfirm('لا الغي')).toBe('no');
    expect(matchConfirm('cancel')).toBe('no');
    expect(matchConfirm('شو عندي؟')).toBeNull();
  });

  it('finds the item the user named, and reports ties instead of guessing', () => {
    const items = [
      { id: '1', name: 'كرسي ذهبي' },
      { id: '2', name: 'كرسي أبيض' },
      { id: '3', name: 'طاولة مستديرة' },
    ];
    expect(bestMatches('الكرسي الذهبي', items).map((i) => i.id)).toEqual(['1']);
    expect(bestMatches('كرسي', items).map((i) => i.id)).toEqual(['1', '2']);
    expect(bestMatches('طاولة', items).map((i) => i.id)).toEqual(['3']);
    expect(bestMatches('خيمة', items)).toEqual([]);
  });

  it('counts workload from the account requests exactly as the platform models them', () => {
    const now = new Date(2026, 11, 11, 10, 0);
    const r = (status: string, extra: Record<string, string> = {}) => ({ r: { status, ...extra } });
    const w = workloadFrom(
      [
        r('Pending', { createdAt: '2026-12-09T08:00:00' }),
        r('Pending', { createdAt: '2026-12-11T08:00:00' }),
        r('AwaitingPayment'),
        r('Confirmed', { startDate: '2026-12-11', endDate: '2026-12-14' }),
        r('Delivered', { endDate: '2026-12-12' }),
        r('Completed'),
        r('Rejected'),
        r('Expired'),
      ],
      now,
    );
    expect(w).toEqual({ pending: 2, active: 3, oldestPendingDays: 2, startsSoon: 1, endsSoon: 1 });
  });

  it('counts only open quote requests that are still before their deadline and not yet quoted', () => {
    const rfqs = [
      { status: 'Open', deadline: '2026-12-15', quotes: [] },
      { status: 'Open', deadline: '2026-12-11', quotes: [] },
      { status: 'Open', deadline: '2026-12-10', quotes: [] },
      { status: 'Open', deadline: '2026-12-20', quotes: [{ businessId: 'me' }] },
      { status: 'Closed', deadline: '2026-12-30', quotes: [] },
      { status: 'Awarded', deadline: '2026-12-30', quotes: [] },
    ];
    expect(openRfqCount(rfqs, 'me', '2026-12-11')).toBe(2);
  });

  it('lists each missing item once, in the UI language', () => {
    const params = ['balloon / بالون، screen / شاشة', 'Balloon / بالون', 'كوشة'];
    expect(missingNames(params, 'ar')).toEqual(['بالون', 'شاشة', 'كوشة']);
    expect(missingNames(params, 'en')).toEqual(['balloon', 'screen', 'كوشة']);
    expect(missingNames([undefined, ''], 'ar')).toEqual([]);
  });

  it('speaks without emoji and reads each sentence in its own language', () => {
    expect(spokenText('صباح الخير يا سارة ☀️')).toBe('صباح الخير يا سارة');
    const parts = speechParts('Customers asked for items: كراسي ذهبية. Consider supplying them.', 'en');
    expect(parts.map((p) => p.lang)).toEqual(['en', 'ar', 'en']);
    expect(speechParts('عندك طلب واحد.', 'ar')).toEqual([{ text: 'عندك طلب واحد.', lang: 'ar' }]);
  });
});

describe('small helpers', () => {
  it('picks the item label in the reply language', () => {
    expect(needLabel('balloons / بالونات', 'ar')).toBe('بالونات');
    expect(needLabel('balloons / بالونات', 'en')).toBe('balloons');
  });
  it('averages ratings', () => {
    expect(ratingStats([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({ avg: 4.3, count: 3 });
    expect(ratingStats([])).toEqual({ avg: 0, count: 0 });
  });
});

import { resolveRelativeDate } from './voice-fill.utils';

describe('relative dates', () => {
  const today = '2026-12-11';
  it('resolves common Arabic and English phrases from today', () => {
    expect(resolveRelativeDate('بعد أسبوع وميزانيتي 800', today)).toBe('2026-12-18');
    expect(resolveRelativeDate('بعد اسبوعين', today)).toBe('2026-12-25');
    expect(resolveRelativeDate('بكرا', today)).toBe('2026-12-12');
    expect(resolveRelativeDate('بعد بكرا', today)).toBe('2026-12-13');
    expect(resolveRelativeDate('بعد 3 ايام', today)).toBe('2026-12-14');
    expect(resolveRelativeDate('in 2 weeks', today)).toBe('2026-12-25');
    expect(resolveRelativeDate('الجمعة الجاي', today)).toBeNull();
  });
});

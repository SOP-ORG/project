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
import { buildBriefing, matchCommand } from './secretary.utils';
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

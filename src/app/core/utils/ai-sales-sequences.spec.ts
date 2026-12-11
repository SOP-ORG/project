/**
 * تسلسلات كاملة من docs/qa/ai-sales-scenarios.md و AI-SALES-UX-2026-12-11.md (الملاحظات 5–8):
 * كل دور يُستخرج ويُدمج فوق ما قبله، ثم تُبنى نية الخطة وكميات البطاقات كما في الويدجت.
 * الجمل منفردة لا تكفي: المهم ما يبقى بعد الدور الأخير.
 */
import { Product } from '../models';
import { defaultQuantity } from '../../shared/components/ai-assistant/chat-bundle';
import { OCCASION_NEEDS } from './ai-plan.utils';
import { extractFacts, isSkip, mergeFacts, nextQuestions, planIntent, SessionFacts, wantsListRebuild, withImpliedStyle } from './chat-session.utils';

const TODAY = '2026-12-11';

function run(turns: string[], start: SessionFacts = {}): SessionFacts {
  let f = start;
  for (const turn of turns) {
    const awaiting = nextQuestions(withImpliedStyle(f))[0] ?? null;
    if (isSkip(turn)) continue;
    f = mergeFacts(f, extractFacts(turn, TODAY, { planning: true, awaiting }));
  }
  return withImpliedStyle(f);
}

const product = (id: string, name: string, keywords: string[] = []) => ({ id, name, keywords }) as unknown as Product;
const CATALOG = {
  chair: product('c1', 'كرسي شيافاري خشبي', ['كرسي', 'chair']),
  table: product('t1', 'طاولة مستديرة 8 أشخاص', ['طاولة', 'table']),
  sound: product('s1', 'نظام صوت مع ميكروفونين', ['صوت', 'sound']),
};
/** كميات البطاقات كما يحسبها الويدجت لنية الخطة. */
const cardQuantities = (f: SessionFacts) => {
  const intent = planIntent(f, OCCASION_NEEDS[f.occasion ?? 'other']);
  return {
    intent,
    chair: defaultQuantity(CATALOG.chair, intent, true),
    table: defaultQuantity(CATALOG.table, intent, true),
    sound: defaultQuantity(CATALOG.sound, intent, true),
  };
};

const S03 = ['عندي تخرج لـ٣٠ شخص، ميزانيتي٢٠٠، ما بدي أشتري', 'اقتصادي، بحديقة البيت بعمان٢٥ديسمبر٢٠٢٦، كراسي وطاولات وصوت'];
const QA6 = 'غالي كثير. ما بدي مسرح ولا إضاءة ولا تصوير. بس ٣٠ كرسي و٤ طاولات وصوت بسيط للإيجار، خليك ضمن ٢٠٠ دينار.';

describe('QA note 6 / S04: «بس ٣٠ كرسي و٤ طاولات وصوت» after a plan', () => {
  it('keeps date, city, rental and budget, excludes stage/lighting/photography, and per-item quantities 30/4/1', () => {
    const before = run(S03);
    const turn = extractFacts(QA6, TODAY);
    expect(wantsListRebuild(turn, before)).toBe(true);
    const f = mergeFacts(before, turn);
    expect(f).toMatchObject({ start: '2026-12-25', end: '2026-12-25', city: 'amman', offer: 'rent', budget: 200, guests: 30 });
    expect(f.exclusions).toEqual(expect.arrayContaining(['stage', 'lighting', 'photography']));
    expect(f.needs).toEqual(['chair', 'table', 'sound']);
    const q = cardQuantities(f);
    expect(q.intent.needs!.flat()).not.toEqual(expect.arrayContaining(['stage']));
    expect(q.intent).toMatchObject({ startDate: '2026-12-25', endDate: '2026-12-25', offer: 'rent', totalBudget: 200 });
    expect([q.chair, q.table, q.sound]).toEqual([30, 4, 1]);
  });

  it('the same message from a stage-heavy default plan (no explicit needs before) replaces the list', () => {
    const before = run(['عندي تخرج لـ٣٠ شخص، ميزانيتي٢٠٠، ما بدي أشتري', 'اقتصادي، بحديقة البيت بعمان٢٥ديسمبر٢٠٢٦']);
    const f = mergeFacts(before, extractFacts(QA6, TODAY));
    expect(f.needs).toEqual(['chair', 'table', 'sound']);
    expect(planIntent(f, OCCASION_NEEDS.graduation).needs!.map((n) => n[0])).toEqual(['chair', 'table', 'sound']);
  });
});

describe('Corrections across turns (S05–S11, S40, S42)', () => {
  const cases: [string, string[], Partial<SessionFacts> & { q?: Record<string, number> }][] = [
    ['S05 quantity correction replaces', ['بدي ٥٠ كرسي', 'قصدي٣٠ مش٥٠'], { q: { chair: 30 } }],
    ['S06 change chairs only', ['بدي٣٠كرسي و٤طاولات', 'خلي الكراسي٤٠ والطاولات زي ما هي'], { q: { chair: 40, table: 4 } }],
    ['S07 two days keeps start', [...S03, 'خليه يومين بدل يوم'], { start: '2026-12-25', end: '2026-12-26' }],
    ['S08 date correction', ['يوم٢٥ديسمبر٢٠٢٦', 'لا، الموعد٢٧ديسمبر'], { start: '2026-12-27' }],
    ['S09 city correction', ['بعمان', 'مش عمان، قصدي إربد'], { city: 'irbid' }],
    ['S10 rent → buy', ['إيجار فقط', 'قصدي شراء مش إيجار'], { offer: 'sale' }],
    ['S11 buy → rent', ['شراء فقط', 'لا، بدي أستأجرهم'], { offer: 'rent' }],
    ['S40 thanks + correction', ['بدي ٣٠ كرسي', 'شكرًا، خلّيهم٤٠ بدل٣٠'], { q: { chair: 40 } }],
    ['S42 mixed language', ['بدي٣٠chairs و٤tables for rent'], { offer: 'rent', q: { chair: 30, table: 4 } }],
  ];
  it.each(cases)('%s', (_n, turns, expected) => {
    const { q, ...rest } = expected;
    const f = run(turns);
    expect(f).toMatchObject(rest);
    if (q) expect(f.quantities).toEqual(q);
  });
});

describe('Scope and negation (S12–S14, S17, S21, S22)', () => {
  it('S12 chairs only, no extras', () => {
    const f = run(['بدي٣٠كرسي فقط، بدون إضافات']);
    expect(f).toMatchObject({ needs: ['chair'], noUpsell: true, quantities: { chair: 30 } });
  });
  it('S13 exclude decor, include sound', () => {
    const f = run(['بدون ديكور وبدي صوت']);
    expect(f.exclusions).toEqual(['decor']);
    expect(f.needs).toEqual(['sound']);
  });
  it('S14 «مش أسود، بدي أبيض» wants white, not black', () => {
    expect(extractFacts('مش أسود، بدي أبيض', TODAY).colours).toEqual({ want: ['ابيض'], avoid: ['اسود'] });
  });
  it('S17 event speakers, not headphones', () => {
    const f = run(['بدي سماعات للحفلة مش سماعات راس']);
    expect(f.needs).toContain('sound');
    expect(f.needs ?? []).not.toContain('headphones');
  });
  it('S21 order-wide budget with 100 chairs', () => {
    expect(run(['بدي١٠٠ كرسي ذهبي، ميزانيتي٣٠٠'])).toMatchObject({ budget: 300, quantities: { chair: 100 } });
  });
  it('S22 unit daily cap is not an order budget', () => {
    expect(run(['الكرسي ما يزيد عن دينارين لليوم']).budget).toBeUndefined();
  });
});

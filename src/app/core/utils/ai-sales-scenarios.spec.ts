/**
 * مصفوفة سيناريوهات المحادثة والسكرتيرة (AI-SALES-UX-2026-12-11.md).
 * تختبر المعنى والأثر (الوقائع، السؤال التالي، التوجيه، الحسابات) لا صياغة تسويقية بعينها.
 */
import {
  detectFollowUp,
  extractFacts,
  isCancelOp,
  isSkip,
  isSupportIssue,
  leadingGreeting,
  mergeFacts,
  nextQuestions,
  plannedNeeds,
  SessionFacts,
  withImpliedStyle,
} from './chat-session.utils';
import { detectSmallTalk } from './ai-chat.utils';
import { OCCASION_NEEDS } from './ai-plan.utils';
import { composeCompare, composeObjection, composeShopReply, factsLine, OfferView, recommendedIndex } from './sales-reply.utils';
import { confirmStillValid, isNegatedAction, isViewRequest, matchCommand, orderSelector, resolveTarget } from './secretary.utils';

const TODAY = '2026-12-11';
/** مترجم اختبار: المفتاح والمعاملات كما هي، لنفحص المعنى لا الصياغة. */
const t = (k: string, p?: Record<string, unknown>) => (p ? `${k}${JSON.stringify(p)}` : k);

/** محادثة متعددة الأدوار كما يفعلها الويدجت: استخراج كل دور ودمجه قبل السؤال التالي. */
function converse(turns: string[], planning = true): { facts: SessionFacts; asked: string[][] } {
  let facts: SessionFacts = {};
  let awaiting: ReturnType<typeof nextQuestions>[number] | null = null;
  const asked: string[][] = [];
  for (const turn of turns) {
    if (isSkip(turn)) facts = mergeFacts(facts, { skipped: awaiting ? nextQuestions(withImpliedStyle(facts)) : [] });
    else facts = mergeFacts(facts, extractFacts(turn, TODAY, { planning, awaiting }));
    const qs = nextQuestions(withImpliedStyle(facts));
    asked.push(qs);
    awaiting = qs[0] ?? null;
  }
  return { facts: withImpliedStyle(facts), asked };
}

describe('Family 1-3: facts are captured every turn and never re-asked', () => {
  const B1 = 'مرحبا، عندي حفلة تخرج لـ٣٠ شخص ومش عارف شو بحتاج، ميزانيتي ٢٠٠ دينار. ساعدني أرتبها بدون ما أشتري معدات.';
  const B2 = 'اقتصادي أكيد، حكيتلك ٢٠٠ دينار و٣٠ شخص، الحفلة بحديقة البيت بعمان يوم ٢٥ ديسمبر ٢٠٢٦. بدي كراسي وطاولات وصوت بسيط.';

  it('baseline Chrome failure: after the 2nd message nothing is asked again', () => {
    const { facts, asked } = converse([B1, B2]);
    expect(asked[0]).toEqual(['date']); // الميزانية والضيوف معروفة، والأولوية مستنتجة من الميزانية
    expect(asked[1]).toEqual([]);
    expect(facts).toMatchObject({
      occasion: 'graduation',
      guests: 30,
      budget: 200,
      offer: 'rent',
      style: 'economy',
      start: '2026-12-25',
      city: 'amman',
      venue: 'outdoor',
      home: true,
      needs: ['chair', 'table', 'sound'],
    });
    // البنود المطلوبة فقط، لا منصة وإضاءة التخرج الافتراضية
    expect(plannedNeeds(facts, OCCASION_NEEDS.graduation).map((w) => w[0])).toEqual(['chair', 'table', 'sound']);
  });

  const cases: [string, string[], Partial<SessionFacts>, string[]][] = [
    ['all facts upfront', ['عرس 150 ضيف بإربد 3 كانون الثاني 2027 ميزانيتي 2000 دينار تأجير فقط'], { occasion: 'wedding', guests: 150, city: 'irbid', start: '2027-01-03', budget: 2000, offer: 'rent' }, []],
    ['details in different order', ['ميزانيتي ٥٠٠ دينار', 'عيد ميلاد', '40 شخص'], { occasion: 'birthday', guests: 40, budget: 500 }, ['date']],
    ['budget first then occasion', ['budget 300 JOD', 'graduation for 25 guests'], { budget: 300, guests: 25, occasion: 'graduation' }, ['date']],
    ['bare number answers the guests question', ['عندي خطوبة', '60'], { occasion: 'engagement', guests: 60 }, ['date', 'budget']],
    ['Persian digits', ['عزاء ۸۰ شخص'], { occasion: 'funeral', guests: 80 }, ['date', 'budget']],
    ['quantity correction: latest wins', ['تخرج 30 شخص', 'لا قصدي 50 شخص'], { guests: 50 }, ['date', 'budget']],
    ['date correction: latest wins', ['حفلة شركة 20 شخص 25/12/2026', 'لا خليها 28/12/2026'], { start: '2026-12-28' }, ['budget']],
    ['skip optional date and budget', ['تخرج 30 شخص', 'تخطي'], { occasion: 'graduation', guests: 30 }, ['style']],
    ['purchase needs no date', ['بدي اشتري كراسي لمكتب الشركة 20 شخص ميزانية 400'], { offer: 'sale', guests: 20, budget: 400 }, []],
    ['english mixed with Arabic numerals', ['Birthday party for ٣٥ guests in Amman, rent only'], { occasion: 'birthday', guests: 35, city: 'amman', offer: 'rent' }, ['date', 'budget']],
    ['"budget" word is not economy style', ['corporate launch 100 guests, my budget is 3000, luxury please'], { style: 'luxury', budget: 3000 }, ['date']],
    ['exclusion removes default need', ['عيد ميلاد 20 شخص بدون ديكور'], { exclusions: ['decor'] }, ['date', 'budget']],
  ];
  it.each(cases)('%s', (_name, turns, expected, lastAsk) => {
    const { facts, asked } = converse(turns);
    expect(facts).toMatchObject(expected);
    expect(asked.at(-1)).toEqual(lastAsk);
  });

  it('«مش عارف…» opening is not a skip: its facts are kept; «تخطي» alone is a skip', () => {
    const { facts, asked } = converse(['مش عارف شو بحتاج لحفلة تخرج 30 شخص ميزانية 200']);
    expect(facts).toMatchObject({ occasion: 'graduation', guests: 30, budget: 200 });
    expect(asked[0]).toEqual(['date']);
    expect(isSkip('تخطي')).toBe(true);
    expect(isSkip('مش عارف شو بحتاج')).toBe(false);
    expect(converse(['عندي خطوبة', 'ما بعرف، تقريبًا 40']).facts.guests).toBe(40);
  });

  it('glued numbers from the Chrome report: «تخرج30 ضيف ميزانية200 إيجار فقط»', () => {
    const { facts, asked } = converse(['تخرج30 ضيف ميزانية200 إيجار فقط']);
    expect(facts).toMatchObject({ occasion: 'graduation', guests: 30, budget: 200, offer: 'rent' });
    expect(asked[0]).toEqual(['date']);
  });

  it('exclusions are honoured in the planned list, and a later request un-excludes', () => {
    const f = converse(['عيد ميلاد 20 شخص بدون ديكور']).facts;
    expect(plannedNeeds(f, OCCASION_NEEDS.birthday).flat()).not.toContain('decor');
    const back = mergeFacts(f, extractFacts('بدي زينة كمان', TODAY));
    expect(back.exclusions).toBeUndefined();
    expect(back.needs).toContain('decor');
  });

  it('unknown fields never overwrite known ones (null/undefined merge)', () => {
    const f = mergeFacts({ guests: 30, budget: 200 }, extractFacts('تمام', TODAY));
    expect(f).toMatchObject({ guests: 30, budget: 200 });
  });

  it('a total budget is not a per-item price', () => {
    expect(extractFacts('بدي كراسي ب 5 دنانير للكرسي', TODAY, { planning: true }).budget).toBeUndefined();
    expect(extractFacts('100 كرسي', TODAY).quantities).toEqual({ chair: 100 });
    expect(extractFacts('100 كرسي', TODAY).guests).toBeUndefined();
  });
});

describe('Family 1 & 7: greetings, support and cancellation routing', () => {
  it.each([
    ['مرحبا', 'greeting'],
    ['شكرا', 'thanks'],
    ['مع السلامة', 'bye'],
    ['hello', 'greeting'],
  ])('small talk «%s»', (msg, kind) => expect(detectSmallTalk(msg)).toBe(kind));

  it('greeting + real request keeps the request (no small-talk short-circuit)', () => {
    const msg = 'مرحبا، بدي 50 كرسي للإيجار';
    expect(detectSmallTalk(msg)).toBeNull();
    expect(leadingGreeting(msg)).toBe(true);
    expect(leadingGreeting('مرحبا')).toBe(false);
  });

  it.each(['طلبي متأخر وما وصل', 'بدي استرجاع فلوسي', 'the chairs arrived broken', 'I want a refund'])(
    'complaint/refund «%s» goes to support, not sales',
    (msg) => expect(isSupportIssue(msg)).toBe(true),
  );

  it.each(['بدي كراسي ذهبية', 'how much is a tent?'])('normal shopping «%s» is not support', (msg) =>
    expect(isSupportIssue(msg)).toBe(false),
  );

  it.each(['إلغاء', 'خلص', 'وقف', 'cancel', 'never mind'])('«%s» cancels the pending conversation step', (msg) =>
    expect(isCancelOp(msg)).toBe(true),
  );
  it('a sentence that merely contains «إلغاء» is not a cancel', () => expect(isCancelOp('شو سياسة الإلغاء عندكم؟')).toBe(false));
});

describe('Family 5: references to the last list, objections and discounts', () => {
  it.each([
    ['الثاني', { kind: 'pick', index: 1 }],
    ['بدي التاني', { kind: 'pick', index: 1 }],
    ['the first one', { kind: 'pick', index: 0 }],
    ['الأرخص', { kind: 'cheapest' }],
    ['the cheapest please', { kind: 'cheapest' }],
    ['خليهم خمسين', { kind: 'quantity', n: 50 }],
    ['make it 40', { kind: 'quantity', n: 40 }],
    ['قصدي تأجير مش شراء', { kind: 'mode', mode: 'rent' }],
    ['نفسه بس أبيض', { kind: 'variant', words: ['ابيض'] }],
    ['same but black', { kind: 'variant', words: ['black'] }],
    ['غالي', { kind: 'objection' }],
    ['too expensive', { kind: 'objection' }],
    ['في خصم؟', { kind: 'discount' }],
    ['شو الفرق بينهم', { kind: 'compare' }],
  ])('«%s»', (msg, expected) => expect(detectFollowUp(msg)).toEqual(expected));

  it('a new full request is not mistaken for a follow-up', () => {
    expect(detectFollowUp('بدي 100 كرسي ذهبي للإيجار بعمان يوم 25 ديسمبر مع طاولات وصوت')).toBeNull();
  });
});

describe('Family 4-6: grounded sales replies', () => {
  const offers: OfferView[] = [
    { name: 'كرسي تيفاني ذهبي', exact: true, cost: 200, deposit: 100, rating: 4.8, ratingCount: 12, quantity: 100 },
    { name: 'كرسي مؤتمرات', exact: false, cost: 150, deposit: 0, rating: 4.1, ratingCount: 5, quantity: 100 },
    { name: 'كرسي شفاف', exact: false, cost: 375, deposit: 50, rating: 4.6, ratingCount: 3, quantity: 100 },
  ];

  it('recommends the exact match within budget, offers a cheaper option with a computed saving, one next step', () => {
    const text = composeShopReply({ offers, budget: 300, days: 1, missingWords: [], item: 'كراسي' }, t);
    expect(text).toContain('ai.sales.recommend{"name":"كرسي تيفاني ذهبي","cost":"200"');
    expect(text).toContain('ai.sales.reason.exactFits');
    expect(text).toContain('"save":"50"');
    expect(text).toContain('ai.sales.tradeoff.notExact');
    expect(text).toContain('ai.sales.deposit{"deposit":"100"}');
    expect(text.match(/ai\.sales\.next\./g)).toHaveLength(1);
    // لا ادعاء خصم أو توفر
    expect(text).not.toMatch(/discount|خصم|متوفر/);
  });

  it('missing colour is stated honestly and the closest same-type options follow', () => {
    const text = composeShopReply({ offers: offers.map((o) => ({ ...o, exact: false })), budget: null, days: null, missingWords: ['اسود'], item: 'كراسي' }, t);
    expect(text.split('\n')[0]).toContain('ai.sales.noExact{"words":"اسود"');
  });

  it('infeasible budget is said explicitly with the real gap', () => {
    const text = composeShopReply({ offers, budget: 100, days: 1, missingWords: [], item: 'كراسي' }, t);
    expect(text).toContain('ai.sales.overBudget{"budget":"100","over":"50"}');
  });

  it('empty catalog result is honest (no invented listing)', () => {
    expect(composeShopReply({ offers: [], budget: null, days: null, missingWords: [], item: 'خيمة' }, t)).toBe('ai.sales.none{"item":"خيمة"}');
  });

  it('recommendation order: exact+fits, exact, fits, first', () => {
    expect(recommendedIndex(offers, 160)).toBe(0); // مطابق حتى لو فوق الميزانية يتقدّم على غير المطابق
    expect(recommendedIndex(offers.map((o) => ({ ...o, exact: false })), 160)).toBe(1);
  });

  it('price objection proposes a real cheaper same-type option with savings; discount is never promised', () => {
    const text = composeObjection({ name: 'كرسي تيفاني ذهبي', cost: 200 }, [{ name: 'كرسي مؤتمرات', cost: 150 }], t, true);
    expect(text).toContain('ai.sales.noDiscount');
    expect(text).toContain('"save":"50"');
    expect(composeObjection({ name: 'A', cost: 100 }, [{ name: 'B', cost: 120 }], t)).toContain('ai.sales.objection.none');
  });

  it('compare states real differences only', () => {
    const text = composeCompare(offers[0], offers[1], t);
    expect(text).toContain('"cheaper":"كرسي مؤتمرات","diff":"50"');
    expect(text).toContain('ai.sales.compare.exact{"name":"كرسي تيفاني ذهبي"}');
    expect(text).toContain('ai.sales.compare.rating');
  });

  it('facts line reflects what the customer said (rental only, budget, place)', () => {
    const line = factsLine({ occasion: 'graduation', guests: 30, start: '2026-12-25', venue: 'outdoor', home: true, city: 'amman', budget: 200, offer: 'rent' }, t);
    expect(line).toContain('ai.sales.facts.guests{"n":30}');
    expect(line).toContain('2026-12-25');
    expect(line).toContain('ai.sales.facts.budget{"n":"200"}');
    expect(line).toContain('ai.sales.facts.rentOnly');
  });
});

describe('Family 10: dashboard secretary safety', () => {
  const links = [
    { path: '/company/orders', label: 'الطلبات', aliases: 'طلبات طلبيات orders' },
    { path: '/company/reports', label: 'التقارير', aliases: 'تقارير reports' },
  ];
  it.each(['لا تحذف المنتج', 'ما ترفض الطلب', "don't delete the chair"])('negation «%s» is a no-op', (msg) =>
    expect(isNegatedAction(msg)).toBe(true),
  );
  it.each(['احذف الكرسي الذهبي', 'ارفض الطلب'])('a real command «%s» is not negated', (msg) => expect(isNegatedAction(msg)).toBe(false));

  it('«اعرض الطلبات المرفوضة» is a view request that opens orders, not a rejection', () => {
    expect(isViewRequest('اعرض الطلبات المرفوضة')).toBe(true);
    expect(isViewRequest('show rejected orders')).toBe(true);
    expect(isViewRequest('ارفض الطلب')).toBe(false);
    expect(matchCommand('اعرض الطلبات المرفوضة', links)).toEqual({ kind: 'go', path: '/company/orders' });
  });

  it('never picks the first target arbitrarily', () => {
    const list = [
      { id: '1', name: 'طلب كراسي ذهبية' },
      { id: '2', name: 'طلب خيمة' },
      { id: '3', name: 'طلب كراسي بيضاء' },
    ];
    expect(resolveTarget(null, list).kind).toBe('needTarget');
    expect(resolveTarget('كراسي', list)).toMatchObject({ kind: 'ambiguous' });
    expect(resolveTarget('خيمة', list)).toEqual({ kind: 'one', item: list[1] });
    expect(resolveTarget('مسرح', list).kind).toBe('none');
    expect(resolveTarget(null, [list[0]])).toEqual({ kind: 'one', item: list[0] });
    // «اقبل أقدم طلب» محدِّد صريح بالتاريخ
    expect(orderSelector('أقدم طلب')).toBe('oldest');
    expect(orderSelector('latest request')).toBe('newest');
    expect(orderSelector('طلب خيمة')).toBeNull();
  });

  it('a yes after the page/account changed or after 2 minutes is stale', () => {
    const c = { url: '/company/orders', userId: 'u1', at: 0 };
    expect(confirmStillValid(c, { url: '/company/orders', userId: 'u1', at: 60_000 })).toBe(true);
    expect(confirmStillValid(c, { url: '/company/products', userId: 'u1', at: 1_000 })).toBe(false);
    expect(confirmStillValid(c, { url: '/company/orders', userId: 'u2', at: 1_000 })).toBe(false);
    expect(confirmStillValid(c, { url: '/company/orders', userId: 'u1', at: 200_000 })).toBe(false);
    expect(confirmStillValid(c, { url: '/company/orders?status=Pending', userId: 'u1', at: 1_000 })).toBe(true);
  });
});

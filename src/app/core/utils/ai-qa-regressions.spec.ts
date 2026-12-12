/**
 * اختبارات انحدار لعيوب فحص QA الفعلي (AI-QA-2026-12-11.md). كل اختبار يعيد سيناريو مؤكداً.
 */
import { firstValueFrom, of, throwError } from 'rxjs';
import type { Order, Product, Rental, ServiceItem } from '../models';
import type { ContractAnalysis } from '../services/ai-tools.service';
import { AddDeps, AddRequest, addRowsToCart } from '../../shared/components/ai-assistant/chat-add';
import { checkContractTotal, classifyContractLine } from './ai-tools.utils';
import { checkCancellation, fixMissing, reviewContract } from './contract-review.utils';
import { normalizeSellerDraft } from './ai-seller.utils';
import { hasForeignScript } from '../services/ai.service';
import { ChatBundle } from '../../shared/components/ai-assistant/chat-bundle';
import {
  explicitDates,
  explicitPeriod,
  explicitTotalBudget,
  isEvening,
  rentOnly,
} from './ai-facts.utils';
import { planBudgetDetailed } from './ai-budget.utils';
import { isClearShopping } from './ai-chat.utils';
import {
  applyExplicitFacts,
  exactMatchIds,
  productType,
  rankProducts,
  rankServices,
  ShoppingIntent,
} from './ai-shopping.utils';
import { collapseRepeats, refineDesignLines, refineTips } from './designer.utils';
import { itemTypeOf, requestedTypes, typeFits } from './item-types.utils';
import { backupOptions, cleanRiskText, dedupeSteps } from './risk-planner.utils';
import { greenFacts, greenMetrics, hasGreenData } from './sustainability.utils';

const TODAY = '2026-12-11';
const QA_CHAT =
  'بدي أستأجر ١٠٠ كرسي ذهبي بعمان يوم ٢٥ ديسمبر ٢٠٢٦ ليوم واحد، ميزانيتي ٣٠٠ دينار. شو المتوفر وكم الإجمالي مع التوصيل؟';

function product(id: string, name: string, extra: Partial<Product> = {}): Product {
  return {
    id,
    companyId: 'c1',
    categoryId: 'furniture',
    name,
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 30,
    dailyPrice: 2,
    deposit: 1,
    setupFee: 0,
    deliveryCompanyIds: ['d1'],
    earlyReturnFeePercent: 0,
    totalQuantity: 500,
    soldQuantity: 0,
    condition: 'Excellent',
    specifications: [],
    qrCode: '',
    keywords: [],
    ratingAvg: 4,
    ratingCount: 2,
    createdAt: '',
    ...extra,
  } as Product;
}

const intent = (over: Partial<ShoppingIntent>): ShoppingIntent => ({
  reply: '',
  categoryIds: [],
  keywords: [],
  maxPrice: null,
  offer: 'any',
  quantity: null,
  ...over,
});

// كتالوج يشبه ما ظهر في الفحص: كراسي بأنواع، وطاولة ملكية ذهبية، وأجهزة شخصية.
const tiffany = product('1', 'كرسي تيفاني ذهبي', { dailyPrice: 2, deposit: 1, setupFee: 0.5, keywords: ['tiffany', 'gold'] });
const conference = product('2', 'كرسي مؤتمرات', { dailyPrice: 1.5 });
const wooden = product('3', 'كرسي خشبي', { dailyPrice: 2.5 });
const acrylic = product('4', 'كرسي أكريليك شفاف', { dailyPrice: 3 });
const royalTable = product('5', 'طاولة ملكية للعروس والعريس ذهبية', { dailyPrice: 35, totalQuantity: 6, keywords: ['gold', 'ذهبي'] });
const roundTable = product('6', 'طاولة مستديرة 10 أشخاص', { dailyPrice: 8 });
const mouse = product('10', 'мышь Amazon Basics', { categoryId: 'decor', description: 'بسيط' });
const laptop = product('11', 'لaptop', { categoryId: 'av', description: 'reusable' });
const headphones = product('13', 'Over-Ear Headphones', { categoryId: 'av', keywords: ['سماعات', 'sound'] });
const soundSystem = product('4s', 'نظام صوت مع ميكروفونين', { categoryId: 'av', dailyPrice: 40 });
const backdrop = product('20', 'خلفية تصوير للحفلات', { categoryId: 'photo', keywords: ['photography', 'تصوير'] });

describe('QA P1: chat keeps the explicit date, rental intent and total budget', () => {
  it('reads Arabic digits, the date, one day and the total budget from the message', () => {
    expect(explicitDates(QA_CHAT, TODAY)).toEqual(['2026-12-25']);
    expect(explicitPeriod(QA_CHAT, TODAY)).toEqual({ start: '2026-12-25', end: '2026-12-25' });
    expect(explicitTotalBudget(QA_CHAT)).toBe(300);
    expect(explicitPeriod('من ٢٥ ديسمبر ٢٠٢٦ إلى ٢٧ ديسمبر ٢٠٢٦', TODAY)).toEqual({ start: '2026-12-25', end: '2026-12-27' });
    expect(explicitPeriod('25/12/2026 لمدة 3 أيام', TODAY)).toEqual({ start: '2026-12-25', end: '2026-12-27' });
    expect(explicitPeriod('25 كانون الأول', TODAY)?.start).toBe('2026-12-25');
    // تاريخ ماضٍ لا يُعتمد
    expect(explicitPeriod('يوم 1 ديسمبر 2026', TODAY)).toBeNull();
  });

  it('turns the model intent into rent + dates + total budget (not a per-item max price)', () => {
    const fromModel = intent({ keywords: ['chair', 'كرسي', 'gold', 'ذهبي'], maxPrice: 300, quantity: 100 });
    const fixed = applyExplicitFacts(fromModel, QA_CHAT, TODAY);
    expect(fixed).toMatchObject({ offer: 'rent', startDate: '2026-12-25', endDate: '2026-12-25', totalBudget: 300, maxPrice: null });
    // سعر للقطعة صريح يبقى سعراً أقصى
    const perItem = applyExplicitFacts(intent({ maxPrice: 5 }), 'بدي كراسي ب 5 دنانير للكرسي', TODAY);
    expect(perItem.maxPrice).toBe(5);
    expect(perItem.totalBudget).toBeUndefined();
  });

  it('shows alternatives unselected, with dates from the message and a deposit-free budget figure', () => {
    const fixed = applyExplicitFacts(
      intent({ keywords: ['chair', 'كرسي', 'gold', 'ذهبي', 'tiffany'], offer: 'rent', quantity: 100 }),
      QA_CHAT,
      TODAY,
    );
    const products = [conference, wooden, tiffany, acrylic];
    const b = new ChatBundle(products, fixed, false, exactMatchIds(products, fixed.keywords), TODAY);
    expect(b.alternatives).toBe(true);
    expect(b.start()).toBe('2026-12-25');
    expect(b.end()).toBe('2026-12-25');
    // لا يُحدَّد أي بديل تلقائياً، فلا مجموع مضلل لخمسة كراسي × 100
    expect(b.selectedCount()).toBe(0);
    expect(b.total()).toBe(0);
    // المطابق للمواصفات (تيفاني ذهبي) أولاً
    expect(b.rows()[0].product.id).toBe('1');
    expect(b.rows()[0].exact).toBe(true);
    // تيفاني 100 × 2 دينار ليوم = 200 إيجار + 50 تركيب = 250؛ التأمين (100) منفصل ولا يدخل الميزانية
    b.toggle(0);
    expect(b.breakdown()).toEqual({ rental: 200, purchase: 0, setup: 50, deposit: 100, cost: 250 });
    expect(b.total()).toBe(250);
    expect(b.rowFits(b.rows()[0])).toBe(true);
    // التوصيل غير محسوب هنا أبداً (يُعرض «غير معروف»)
    expect(Object.keys(b.breakdown())).not.toContain('delivery');
  });

  it('keeps a whole-event bundle selected (complementary items, not alternatives)', () => {
    const b = new ChatBundle([tiffany, roundTable], intent({ offer: 'rent', quantity: 50 }), true, undefined, TODAY);
    expect(b.alternatives).toBe(false);
    expect(b.selectedCount()).toBe(2);
  });

  it('defaults dated one-off equipment to rental unless the customer asked to buy', () => {
    const dated = new ChatBundle(
      [tiffany],
      intent({ offer: 'any', startDate: '2026-12-25', endDate: '2026-12-25' }),
      false,
      undefined,
      TODAY,
    );
    expect(dated.rows()[0].mode).toBe('rent');

    const buying = new ChatBundle(
      [tiffany],
      intent({ offer: 'sale', startDate: '2026-12-25', endDate: '2026-12-25' }),
      false,
      undefined,
      TODAY,
    );
    expect(buying.rows()[0].mode).toBe('buy');
  });

  it('routes a clear shopping request straight to search, but not support questions', () => {
    expect(isClearShopping(QA_CHAT)).toBe(true);
    expect(isClearShopping('وين طلب الكراسي تبعي؟')).toBe(false);
    expect(isClearShopping('مرحبا')).toBe(false);
  });
});

describe('QA P1: shared matching respects item type and listing kind', () => {
  const chairRequest = intent({ keywords: ['chair', 'كرسي', 'tiffany', 'تيفاني', 'gold', 'ذهبي'], categoryIds: ['furniture'], offer: 'rent' });

  it('never returns a table for a chair request, and marks the exact match', () => {
    const list = rankProducts([royalTable, tiffany, conference, wooden, acrylic, roundTable], chairRequest, 10, true);
    expect(list.map((p) => p.id)).not.toContain('5');
    expect(list.map((p) => p.id)).not.toContain('6');
    expect(list.map((p) => p.id)).toContain('1');
    expect([...exactMatchIds(list, chairRequest.keywords)]).toEqual(['1']);
  });

  it('does not offer a computer mouse as decoration or a laptop as a green product', () => {
    const decor = intent({ keywords: ['decor', 'ديكور', 'simple', 'بسيط'], categoryIds: ['decor'] });
    expect(rankProducts([mouse], decor, 5, true)).toEqual([]);
    expect(productType(mouse)).toBe('computing');
    expect(typeFits(productType(laptop), requestedTypes(['reusable', 'قابل لإعادة الاستخدام']))).toBe(false);
  });

  it('does not treat headphones as event sound', () => {
    const sound = intent({ keywords: ['sound system', 'نظام صوت', 'speaker', 'سماعات'], categoryIds: ['av'] });
    expect(itemTypeOf('Over-Ear Headphones')).toBe('headphones');
    expect(itemTypeOf('سماعات رأس لاسلكية')).toBe('headphones');
    expect(rankProducts([headphones, soundSystem], sound, 5, true).map((p) => p.id)).toEqual(['4s']);
  });

  it('never substitutes a backdrop product for a photographer service', () => {
    const photographer = intent({ keywords: ['photographer', 'مصور', 'تصوير'] });
    expect(rankProducts([backdrop], photographer, 5, true)).toEqual([]);
    const photoService = { id: 'ph', name: 'مصور فوتوغرافي للحفلات', description: '', categoryId: 'photo', type: 'service', capacity: 1, basePrice: 150, pricingModel: 'perBooking', ratingAvg: 4 } as unknown as ServiceItem;
    const decorService = { id: 'dc', name: 'تنسيق ديكور', description: 'تنسيق ركن تصوير', categoryId: 'photo', type: 'service', capacity: 1, basePrice: 80, pricingModel: 'perBooking', ratingAvg: 5 } as unknown as ServiceItem;
    expect(rankServices([photoService, decorService], photographer).map((s) => s.id)).toEqual(['ph']);
    const plan = planBudgetDetailed(
      300,
      [{ itemType: 'service', item: 'مصور', keywords: ['photographer', 'مصور'], weight: 1, quantity: 1, rent: false, note: '' }],
      [backdrop],
      [],
      [photoService, decorService],
      { guests: 100, hours: 4 },
    );
    expect(plan.lines[0].alternatives.map((a) => a.product.id)).toEqual(['ph']);
  });

  it('risk backups for «طاولات» are tables and for «كراسي» are chairs', () => {
    const approved = new Set(['c2']);
    const mixed = [
      { ...tiffany, companyId: 'c2' },
      { ...roundTable, companyId: 'c2' },
    ];
    const tables = { categoryId: 'furniture', params: { title: 'طاولات' } };
    const chairs = { categoryId: 'furniture', params: { title: 'كراسي' } };
    expect(backupOptions(tables, mixed, [], approved).map((o) => o.id)).toEqual(['6']);
    expect(backupOptions(chairs, mixed, [], approved).map((o) => o.id)).toEqual(['1']);
  });
});

describe('QA P1/P2: designer keeps practical quantities, the date and the evening constraint', () => {
  const description =
    'حفل تخرج خارجي في عمان مساء 25 ديسمبر 2026، 50 ضيف، ميزانية إجمالية 300 دينار، يلزم كراسي وطاولات وصوت، لا أريد شراء أي معدات.';

  it('extracts date, evening, rent-only and total budget from the description', () => {
    expect(explicitPeriod(description, TODAY)?.start).toBe('2026-12-25');
    expect(isEvening(description)).toBe(true);
    expect(rentOnly(description)).toBe(true);
    expect(explicitTotalBudget(description)).toBe(300);
    expect(isEvening('تحليل الفعالية صباحاً')).toBe(false);
  });

  it('derives table count from real seating and drops repeated or duplicate lines', () => {
    const lines = refineDesignLines(
      [
        { itemType: 'product', item: 'طاولات', keywords: ['table', 'طاولة'], weight: 2, quantity: 20, rent: false, note: '', products: [roundTable] },
        { itemType: 'product', item: 'كراسي', keywords: ['chair', 'كرسي'], weight: 2, quantity: 50, rent: true, note: '', products: [tiffany] },
        { itemType: 'product', item: 'كراسي إضافية', keywords: ['chair'], weight: 1, quantity: 10, rent: true, note: '', products: [conference] },
        { itemType: 'product', item: 'شموع وشموع', keywords: ['candle', 'شموع'], weight: 1, quantity: 10, rent: true, note: '', products: [] },
      ],
      { guests: 50, evening: true, rentOnly: true },
    );
    expect(lines.map((l) => l.item)).toEqual(['طاولات', 'كراسي', 'شموع']);
    expect(lines[0].quantity).toBe(5);
    expect(lines[0].assumption).toEqual({ key: 'ai.designer.qty.table', params: { guests: 50, n: 5, cap: 10 } });
    expect(lines[0].rent).toBe(true);
    expect(collapseRepeats('شموع وشموع')).toBe('شموع');
  });

  it('removes natural-light tips for an evening event only', () => {
    const tips = ['استفد من الإضاءة الطبيعية في المكان', 'رتّب الكراسي على شكل نصف دائرة'];
    expect(refineTips(tips, { evening: true })).toEqual([tips[1]]);
    expect(refineTips(tips, { evening: false })).toEqual(tips);
  });
});

describe('QA P2: sustainability, risk wording and language validation', () => {
  it('treats no orders as insufficient data, not a negative assessment', () => {
    const m = greenMetrics([], () => undefined);
    expect(hasGreenData(m)).toBe(false);
    expect(m.score).toBeNull();
    expect(greenFacts(m)).toContain('NO DATA');
    expect(greenFacts(m)).toContain('Do NOT say the plan is or is not environmentally friendly');
  });

  it('uses the event date instead of «the next day» and hides internal ids/levels', () => {
    const raw = 'R7 [medium] تأكد من توفر الكراسي في اليوم التالي';
    const clean = cleanRiskText(raw, '2026-12-13', 2);
    expect(clean).not.toMatch(/R7|\[medium\]|اليوم التالي/);
    expect(clean).toContain('2026-12-13');
    expect(cleanRiskText('Confirm the tent tomorrow', '2026-12-13', 2)).toBe('Confirm the tent on 2026-12-13');
    // الحدث فعلاً بعد يوم واحد: تبقى العبارة
    expect(cleanRiskText('تأكد في اليوم التالي', '2026-12-12', 1)).toContain('اليوم التالي');
    expect(dedupeSteps(['تحقق من توفر الكراسي البديلة', 'تحقق من توفر الكراسي البديلة الآن', 'احجز مورداً ثانياً'])).toHaveLength(2);
  });

  it('rejects corrupted generated prose but keeps real catalog names', () => {
    expect(hasForeignScript({ text: 'ت bốّأ المكان بإضاءة دافئة' })).toBe(true);
    const catalogPrompt = 'Products: мышь Amazon Basics; كرسي تيفاني';
    expect(hasForeignScript({ name: 'мышь Amazon Basics', text: 'منتج مناسب' }, catalogPrompt)).toBe(false);
    expect(hasForeignScript({ text: 'Привет' }, catalogPrompt)).toBe(true);
    expect(hasForeignScript({ text: 'كرسي تيفاني ذهبي مناسب' })).toBe(false);
  });
});

describe('QA P1: chat add-to-cart fails closed when availability cannot be verified', () => {
  const chair = product('c1', 'كرسي تيفاني ذهبي', { companyId: 'co1' });
  const table = product('t1', 'طاولة مستديرة', { companyId: 'co2' });
  const rows = (ps: Product[]): AddRequest[] => ps.map((p) => ({ product: p, quantity: 10, mode: 'rent' }));
  const deps = (fail: { rentalsFor?: string; orders?: boolean }) => {
    const add = vi.fn();
    const d: AddDeps = {
      rentals: (id) => (fail.rentalsFor === id ? throwError(() => new Error('network')) : of([] as Rental[])),
      orders: () => (fail.orders ? throwError(() => new Error('500')) : of([] as Order[])),
      cartItems: () => [],
      add,
    };
    return { d, add };
  };
  const run = (r: AddRequest[], d: AddDeps) =>
    firstValueFrom(addRowsToCart(r, '2026-12-25', '2026-12-25', d)).then(
      (v) => ({ ok: true as const, v }),
      () => ({ ok: false as const }),
    );

  it('adds nothing when the rentals lookup fails', async () => {
    const { d, add } = deps({ rentalsFor: 'c1' });
    expect((await run(rows([chair]), d)).ok).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });

  it('adds nothing when the orders lookup fails', async () => {
    const { d, add } = deps({ orders: true });
    expect((await run(rows([chair]), d)).ok).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });

  it('adds nothing (no partial write) when only the second product lookup fails', async () => {
    const { d, add } = deps({ rentalsFor: 't1' });
    expect((await run(rows([chair, table]), d)).ok).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });

  it('adds normally when lookups succeed with no reservations (MockAPI 404 is mapped to [] upstream)', async () => {
    const { d, add } = deps({});
    const r = await run(rows([chair, table]), d);
    expect(r.ok && r.v.added).toBe(2);
    expect(add).toHaveBeenCalledTimes(2);
  });
});

describe('QA P1: contract analyzer on the synthetic quote.txt', () => {
  // نص الملف .local/ai-qa/quote.txt حرفياً (بيانات اصطناعية).
  const QUOTE =
    'TEST QUOTE - SYNTHETIC DATA ONLY. Event: 25 December 2026. Currency: JOD. Rental: 100 gold chairs x 2 JOD per chair per day x 1 day = 200 JOD. Delivery: 30 JOD. Installation: 20 JOD. Non-refundable service total: 250 JOD. Refundable security deposit: 100 JOD. Amount payable now: 350 JOD. Cancellation less than 48 hours before the event: 50% of the 250 JOD service total. Do not assume tax: tax treatment is unspecified. Deposit is refundable subject to documented damage. Seller signature: blank. Customer signature: blank.';
  // ما أعاده النموذج فعلاً في الفحص: خمسة أسطر كلها كبنود، وشرط معكوس مع استرداد، والتاريخ ناقص.
  const modelOutput: ContractAnalysis = {
    summary: 'عرض سعر لاستئجار 100 كرسي ذهبي بقيمة 350 جد.',
    lines: [
      { description: 'إيجار 100 كرسي ذهبي', amount: 200 },
      { description: 'التوصيل', amount: 30 },
      { description: 'التركيب', amount: 20 },
      { description: 'تأمين مسترد', amount: 100 },
      { description: 'المبلغ المطلوب الآن', amount: 350 },
    ],
    statedTotal: 350,
    hiddenCosts: [],
    risks: [],
    cancellation: 'الإلغاء قبل 48 ساعة من الفعالية مع رد 50% من قيمة الخدمات.',
    missing: ['تاريخ ووقت الفعالية', 'شروط المسؤولية'],
    highlights: [],
  };
  const reviewed = reviewContract(modelOutput, QUOTE, TODAY);

  it('separates services 250, refundable deposit 100 and payable 350 without a false mismatch', () => {
    expect(reviewed.lines.map((l) => l.kind)).toEqual(['item', 'item', 'item', 'deposit', 'payable']);
    const c = checkContractTotal(reviewed.lines, reviewed.statedTotal);
    expect(c).toMatchObject({ sum: 250, deposit: 100, payable: 350, difference: 0, includesDeposit: true });
    // نفس الأسطر بالإنجليزية كما في الملف
    const en = ['Rental', 'Delivery', 'Installation', 'Non-refundable service total', 'Refundable security deposit', 'Amount payable now'];
    const amounts = [200, 30, 20, 250, 100, 350];
    const lines = en.map((d, i) => ({ description: d, amount: amounts[i], kind: classifyContractLine(d, 'item', amounts[i]) }));
    expect(lines.map((l) => l.kind)).toEqual(['item', 'item', 'item', 'subtotal', 'deposit', 'payable']);
    expect(checkContractTotal(lines, 350)).toMatchObject({ sum: 250, subtotal: 250, deposit: 100, payable: 350, difference: 0 });
    // فرق حقيقي ما زال يُكتشف
    expect(checkContractTotal([...lines.slice(0, 2), ...lines.slice(3)], 350).difference).not.toBe(0);
  });

  it('rejects the reversed/refund cancellation wording and shows the source clause with the 125 fee', () => {
    const k = reviewed.cancellationCheck!;
    expect(k.verified).toBe(false);
    expect(k.evidence).toBe('Cancellation less than 48 hours before the event: 50% of the 250 JOD service total.');
    expect(k.penalty).toBe(125);
    // صياغة أمينة تُقبل
    expect(checkCancellation('عند الإلغاء خلال أقل من 48 ساعة قبل الفعالية يدفع العميل 50% من 250 دينار.', QUOTE).verified).toBe(true);
    // الصور: لا نص للتحقق
    expect(checkCancellation('anything', null).verified).toBeNull();
  });

  it('keeps time as missing but drops the date that the quote states, and fixes «جد»', () => {
    expect(reviewed.missing).toEqual(['وقت بدء الفعالية وانتهائها', 'شروط المسؤولية']);
    expect(fixMissing(['Event date'], QUOTE, TODAY)).toEqual([]);
    expect(reviewed.summary).toContain('350 دينار');
    expect(reviewed.summary).not.toContain('جد');
  });
});

describe('QA P2: seller assistant mentions the size once', () => {
  it('drops a duplicate size sentence and a duplicate size spec', () => {
    const d = normalizeSellerDraft(
      {
        description:
          'كرسي ذهبي معدني بقماش أبيض مناسب للأعراس. مقاسه 45×45 سم. المقاس 45x45cm.',
        keywords: ['كرسي'],
        categoryId: null,
        specifications: [
          { key: 'المقاس', value: '45×45 سم' },
          { key: 'Size', value: '45x45cm' },
          { key: 'اللون', value: 'ذهبي' },
        ],
      },
      [],
    );
    expect(d.description).toBe('كرسي ذهبي معدني بقماش أبيض مناسب للأعراس. مقاسه 45×45 سم.');
    expect(d.specifications.map((s) => s.key)).toEqual(['المقاس', 'اللون']);
  });
});

describe('QA P1: contract review edge cases', () => {
  it('accepts «not stated» when the contract has no cancellation clause', () => {
    const src = 'Rental: 10 chairs = 20 JOD. Total: 20 JOD.';
    expect(checkCancellation('غير مذكور', src).verified).toBe(true);
    expect(checkCancellation('Not stated', src).verified).toBe(true);
    expect(checkCancellation('Full refund if cancelled 7 days before', src).verified).toBe(false);
  });

  it('treats a plain «Total» that includes the refundable deposit as matching', () => {
    const lines = [
      { description: 'Rental', amount: 200 },
      { description: 'Delivery', amount: 50 },
      { description: 'Security deposit', amount: 100 },
      { description: 'Total', amount: 350 },
    ].map((l) => ({ ...l, kind: classifyContractLine(l.description, undefined, l.amount) }));
    expect(checkContractTotal(lines, 350)).toMatchObject({ sum: 250, deposit: 100, difference: 0, includesDeposit: true });
  });

  it('does not read «update» or «timeline» as date/time', () => {
    expect(fixMissing(['Timeline for setup', 'Policy update terms'], 'Event: 25 December 2026.', TODAY)).toEqual([
      'Timeline for setup',
      'Policy update terms',
    ]);
  });

  it('takes the percentage from the sentence it appears in', () => {
    const src = 'Cancellation must be in writing. Cancellation less than 48 hours before: 50% of 250 JOD.';
    expect(checkCancellation('x', src).penalty).toBe(125);
  });
});

describe('QA P1: real qwen2.5 output for quote.txt (captured 2026-12-11) after code review', () => {
  const QUOTE =
    'TEST QUOTE - SYNTHETIC DATA ONLY. Event: 25 December 2026. Currency: JOD. Rental: 100 gold chairs x 2 JOD per chair per day x 1 day = 200 JOD. Delivery: 30 JOD. Installation: 20 JOD. Non-refundable service total: 250 JOD. Refundable security deposit: 100 JOD. Amount payable now: 350 JOD. Cancellation less than 48 hours before the event: 50% of the 250 JOD service total. Do not assume tax: tax treatment is unspecified. Deposit is refundable subject to documented damage. Seller signature: blank. Customer signature: blank.';
  const live: ContractAnalysis = {
    summary: 'تكلفة الإيجار: 200 دينار، المبلغ المستحق الآن: 350 دينار.',
    lines: [
      { description: 'إيجار الكراسي', amount: 200, kind: 'item' },
      { description: 'التوصيل', amount: 30, kind: 'item' },
      { description: 'التركيب', amount: 20, kind: 'item' },
      { description: 'مبلغ القابل للرد', amount: 100, kind: 'deposit' },
      { description: 'المبلغ المستحق الآن', amount: 350, kind: 'payable' },
    ],
    statedTotal: 350,
    hiddenCosts: [],
    risks: [],
    cancellation: 'الغاء قبل 48 ساعة من الحدث: 50٪ من مجموع الرسوم البالغ 250 دينار',
    missing: ['التاريخ الدقيق للحدث', 'ضمانات المسؤولية'],
    highlights: [],
  };

  it('reconciles, flags the reversed condition and drops the stated date', () => {
    const r = reviewContract(live, QUOTE, TODAY);
    expect(checkContractTotal(r.lines, r.statedTotal)).toMatchObject({ sum: 250, deposit: 100, payable: 350, difference: 0 });
    expect(r.cancellationCheck).toMatchObject({ verified: false, penalty: 125 });
    expect(r.missing).toEqual(['ضمانات المسؤولية']);
  });
});

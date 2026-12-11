/**
 * متابعات QA بعد التسلسلات (AI-SALES-UX-2026-12-11 الملاحظات 7–10، docs/qa D01/D05):
 * خصم بجملة طويلة، لون مرفوض لا يُعدّ مطابقاً، عرض الطلبات المرفوضة بحالتها، شرح درجة المورّد.
 */
import { describe, expect, it } from 'vitest';
import { Product } from '../models';
import { exactMatchIds } from './ai-shopping.utils';
import { detectFollowUp, extractFacts, mergeFacts, outOfScopeItem, wantsListRebuild } from './chat-session.utils';
import { acceptsStatus, isScoreQuestion, isViewRequest, statusOfView } from './secretary.utils';
import { forcedSupportTopics } from './ai-support.utils';
import { QUALITY_WEIGHTS, qualityScore } from './stats.utils';

const TODAY = '2026-12-11';

describe('QA note 8: discount question in a long sentence', () => {
  it('is a discount follow-up, not a new search that loses quantity, date and budget', () => {
    expect(detectFollowUp('إذا أخذت منك الكراسي والطاولات مع بعض بتعمللي خصم؟ ما بدي يزيد المبلغ عن ميزانيتي.')).toEqual({ kind: 'discount' });
    expect(detectFollowUp('If I take the chairs and the tables together, can you give me a discount? I cannot go over my budget.')).toEqual({ kind: 'discount' });
  });

  it('a long new shopping request is still not a follow-up', () => {
    expect(detectFollowUp('بدي 100 كرسي ذهبي للإيجار بعمان يوم 25 ديسمبر مع طاولات وصوت وإضاءة للحفلة')).toBeNull();
  });

  it('a long price objection is recognised, a long unrelated sentence is not', () => {
    expect(detectFollowUp('غالي كثير عليي، ما بقدر أدفع هيك مبلغ للحفلة')).toEqual({ kind: 'objection' });
    expect(detectFollowUp('اليوم رحت على السوق واشتريت اشي كثير حلو للبيت وبدي رأيك فيه هلق')).toBeNull();
  });
});

describe('QA note 7: requested colour must be part of the exact label', () => {
  const chair = (id: string, name: string) => ({ id, name, description: '', keywords: ['chair', 'كرسي'] }) as unknown as Product;
  const items = [chair('gold', 'كرسي ذهبي'), chair('clear', 'كرسي شفاف'), chair('wood', 'كرسي خشبي')];

  it('colour omitted from the model keywords but present in the message: nothing is called an exact match', () => {
    expect(extractFacts('بدي نفس الكرسي بس أسود', TODAY).colours).toEqual({ want: ['اسود'], avoid: [] });
    expect([...exactMatchIds(items, ['كرسي', 'اسود'])]).toEqual([]);
  });

  it('a refused colour is never an exact match even when the request has no other attribute', () => {
    expect([...exactMatchIds(items, ['كرسي'], ['ذهبي'])].sort()).toEqual(['clear', 'wood']);
  });

  it('colours are only taken from the turn that states them', () => {
    const f1 = mergeFacts({}, extractFacts('بدي ٣٠ كرسي', TODAY));
    expect(f1.colours).toBeUndefined();
  });
});

describe('D01 / note 9: viewing rejected orders opens the rejected bucket, read-only', () => {
  it.each([
    ['اعرضلي الطلبات المرفوضة، عرض فقط بدون ما تغيّري أي طلب', 'Rejected'],
    ['show me the cancelled orders', 'Cancelled'],
    ['وريني الطلبات المنتظرة', 'Pending'],
    ['show completed rentals', 'Completed'],
  ])('«%s» → %s', (text, status) => {
    expect(isViewRequest(text)).toBe(true);
    expect(statusOfView(text)).toBe(status);
  });

  it('only request lists take ?status=', () => {
    expect(acceptsStatus('/company/orders')).toBe(true);
    expect(acceptsStatus('/company/rentals')).toBe(true);
    expect(acceptsStatus('/provider/bookings?x=1')).toBe(true);
    expect(acceptsStatus('/company/products')).toBe(false);
    expect(acceptsStatus('/company/orders-report')).toBe(false);
  });
});

describe('D05 / note 10: supplier score is explained from the site formula', () => {
  it.each([
    'شو يعني درجة المورّد؟ وكيف بقدر أحسنها؟ احكيلي حسب طريقة حساب الموقع',
    'how is my supplier score calculated?',
    'اشرحلي درجة المورد',
  ])('«%s» is a score question', (text) => expect(isScoreQuestion(text)).toBe(true));

  it('opening a page or unrelated text is not a score question', () => {
    expect(isScoreQuestion('افتحي صفحة الطلبات')).toBe(false);
    expect(isScoreQuestion('درجة المورد')).toBe(false);
  });

  it('the explained weights are the ones qualityScore uses', () => {
    expect(QUALITY_WEIGHTS.rating + QUALITY_WEIGHTS.completion + QUALITY_WEIGHTS.acceptance).toBeCloseTo(1);
    expect(qualityScore({ ratingAvg: 5, ratingCount: 4, completed: 4, rejected: 0, cancelled: 0, expired: 0, totalReceived: 4 })).toBe(100);
    expect(qualityScore({ ratingAvg: 0, ratingCount: 0, completed: 4, rejected: 0, cancelled: 0, expired: 0, totalReceived: 4 })).toBe(50);
  });
});

describe('routing rule the widget applies to a turn after a plan (QA notes 6 and 8)', () => {
  const before = mergeFacts(
    mergeFacts({}, extractFacts('عندي تخرج لـ٣٠ شخص، ميزانيتي٢٠٠، ما بدي أشتري', TODAY, { planning: true })),
    extractFacts('اقتصادي، بحديقة البيت بعمان٢٥ديسمبر٢٠٢٦، كراسي وطاولات وصوت', TODAY, { planning: true }),
  );
  const rebuilds = (msg: string, prior = before) => {
    const early = detectFollowUp(msg);
    return (!early || early.kind === 'objection') && wantsListRebuild(extractFacts(msg, TODAY), prior);
  };

  it('the exclusion + per-item quantities message rebuilds the plan even though it starts with an objection', () => {
    expect(rebuilds('غالي كثير. ما بدي مسرح ولا إضاءة ولا تصوير. بس ٣٠ كرسي و٤ طاولات وصوت بسيط للإيجار، خليك ضمن ٢٠٠ دينار.')).toBe(true);
  });

  it('the discount question names chairs and tables but is a question, not a new list', () => {
    expect(rebuilds('إذا أخذت منك الكراسي والطاولات مع بعض بتعمللي خصم؟ ما بدي يزيد المبلغ عن ميزانيتي.')).toBe(false);
  });

  it('a first message with two items and no earlier facts is not a rebuild', () => {
    expect(rebuilds('بدي ٥٠ كرسي و١٠ طاولات', {})).toBe(false);
  });
});

describe('browser QA round: honest replies to out-of-scope and late-order messages', () => {
  it.each([
    ['عندكم طيارة خاصة للحفلة؟', true],
    ['بدي يخت للعرس', true],
    ['do you have a private jet for the party?', true],
    ['بدي ٣٠ كرسي وطاولات', false],
    ['بدي إضاءة للحفلة', false],
  ])('«%s» out of scope: %s', (text, expected) => expect(outOfScopeItem(text) !== null).toBe(expected));

  it.each([
    ['طلبي متأخر وأنا متضايق', ['status', 'delivery']],
    ['وين طلبي؟ ما وصل لسا', ['status', 'delivery']],
    ['my order is late and I am upset', ['status', 'delivery']],
    ['the delivery hasn\'t arrived yet', ['status', 'delivery']],
    ['أنا متأخر بإرجاع المعدات شو الغرامة؟', null],
    ['I returned the items late, what is the fee?', null],
    ['بدي ٣٠ كرسي', null],
  ])('«%s» is routed by a code rule: %j', (text, expected) => expect(forcedSupportTopics(text)).toEqual(expected));
});

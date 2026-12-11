import type { MarketSignal } from '../services/market-signals.service';
import { foldText } from './text.utils';

/** ما يكفي لفحص التغطية: اسم ووصف وكلمات مفتاحية وكمية متاحة إن وُجدت. */
export interface CatalogEntry {
  name: string;
  description?: string;
  keywords?: string[];
  stock?: number;
}

export interface Opportunity {
  key: string;
  /** أكثر صيغة تكررت كما كتبها العملاء. */
  label: string;
  /** صيغ أخرى للطلب نفسه (للعرض). */
  variants: string[];
  count: number;
  days: number;
  lastSeen: string;
  recent: number;
  sources: Record<string, number>;
  /** أكبر كمية طُلبت في بلاغ نقص. */
  maxQuantity: number;
  cities: string[];
  /** none: لا منتج يطابق، weak: مطابق ضعيف أو كمية غير كافية. */
  coverage: 'none' | 'weak';
  matches: number;
  score: number;
}

/** كلمات لا تحدد نوع المنتج: تُحذف قبل التجميع. */
const STOP = new Set(
  foldText(
    [
      'بدي اريد أريد ابغى ابي محتاج احتاج عندي في من على الى إلى عن مع لل ل و او أو بس كمان هل شو ايش',
      'للايجار للإيجار ايجار إيجار شراء للبيع رخيص رخيصه حلو حلوه كبير صغير جديد مستعمل عدد قطعه قطع',
      'حفله حفلة مناسبه مناسبة عرس عيد ميلاد مؤتمر فعاليه فعالية لحفله لحفلة',
      'i need want for the a an of and or to with rent rental buy cheap big small new some please event party',
    ].join(' '),
  ).split(/\s+/),
);

/** «ال» و«لل» و«بال» و«وال»… في أول الكلمة: «للمؤتمرات» و«المؤتمرات» كلمة واحدة. */
function stripArticle(w: string): string {
  const m = w.match(/^(?:ال|لل|بال|وال|كال|فال)(.{3,})$/);
  return m ? m[1] : w;
}

/** كلمات تحدد نوع الطلب: بلا أرقام ولا كلمات عامة، وبلا «ال» التعريف. */
export function topicWords(text: string): string[] {
  return [
    ...new Set(
      foldText(text)
        .replace(/[^\p{L}\s]/gu, ' ')
        .split(/\s+/)
        .map(stripArticle)
        .filter((w) => w.length > 2 && !STOP.has(w)),
    ),
  ];
}

/** «balloon / بالون» → [«balloon»، «بالون»]. نص البحث يبقى كما هو. */
function terms(s: MarketSignal): string[] {
  return s.items.length ? s.items : [s.query];
}

function wordsOf(term: string): string[] {
  return term
    .split(/\s*\/\s*/)
    .flatMap((part) => topicWords(part))
    .slice(0, 6);
}

/** كلمة النوع لكل صيغة: «balloon / بالون» → [balloon، بالون]، «كشك تسجيل تفاعلي» → [كشك]. */
function headsOf(term: string): string[] {
  return term
    .split(/\s*\/\s*/)
    .map((part) => topicWords(part)[0])
    .filter((w): w is string => !!w);
}

/** يطابق إن تشاركا كلمة نوع واحدة على الأقل (مثل «كشك» في «كشك تسجيل» و«أكشاك تسجيل تفاعلية»). */
function overlaps(a: string[], b: string[]): boolean {
  return a.some((w) => b.some((x) => x === w || (w.length > 3 && x.length > 3 && (x.includes(w) || w.includes(x)))));
}

/**
 * يحوّل الطلبات التي لم تجد نتيجة إلى فرص واضحة للمورّدين: يجمّع الطلبات المتشابهة،
 * ويعدّها، ويفحص هل الكتالوج الحالي يغطيها. ما يغطيه الكتالوج بشكل كافٍ لا يُعرض.
 */
export function buildOpportunities(
  signals: MarketSignal[],
  catalog: CatalogEntry[],
  now: Date = new Date(),
): Opportunity[] {
  interface Group {
    /** كلمات النوع الثابتة من أول طلب في المجموعة: لا تكبر فتبتلع طلبات أخرى. */
    heads: string[];
    words: string[];
    texts: Map<string, number>;
    signals: MarketSignal[];
  }
  const groups: Group[] = [];
  for (const s of signals) {
    for (const term of terms(s)) {
      const words = wordsOf(term);
      const heads = headsOf(term);
      if (!heads.length) continue;
      const g = groups.find((x) => overlaps(x.heads, heads));
      if (g) {
        g.texts.set(term, (g.texts.get(term) ?? 0) + 1);
        if (!g.signals.includes(s)) g.signals.push(s);
      } else {
        groups.push({ heads, words, texts: new Map([[term, 1]]), signals: [s] });
      }
    }
  }

  const index = catalog.map((c) => ({
    text: foldText([c.name, c.description ?? '', ...(c.keywords ?? [])].join(' ')),
    stock: c.stock,
  }));
  const weekAgo = new Date(now.getTime() - 7 * 864e5).toISOString();

  return groups
    .map((g): Opportunity | null => {
      // التغطية بكلمة النوع: «كشك» لا يغطيه منتج فيه «تسجيل» فقط.
      const matching = index.filter((c) => g.heads.some((w) => c.text.includes(w)));
      const maxQuantity = Math.max(0, ...g.signals.map((s) => s.quantity ?? 0));
      const shortage = g.signals.some((s) => s.kind === 'shortage');
      const stock = matching.reduce((sum, c) => sum + (c.stock ?? 0), 0);
      const coverage: Opportunity['coverage'] | 'ok' = !matching.length
        ? 'none'
        : matching.length < 2 || shortage || (maxQuantity > 0 && stock < maxQuantity)
          ? 'weak'
          : 'ok';
      if (coverage === 'ok') return null;
      const sorted = [...g.texts.entries()].sort((a, b) => b[1] - a[1]);
      const days = new Set(g.signals.map((s) => s.at.slice(0, 10))).size;
      const recent = g.signals.filter((s) => s.at >= weekAgo).length;
      const sources: Record<string, number> = {};
      for (const s of g.signals) sources[s.source] = (sources[s.source] ?? 0) + 1;
      const count = g.signals.length;
      return {
        key: [...g.heads, ...g.words].slice(0, 3).join('-'),
        label: sorted[0][0],
        variants: sorted.slice(1, 4).map(([t]) => t),
        count,
        days,
        lastSeen: g.signals.map((s) => s.at).sort().at(-1) ?? '',
        recent,
        sources,
        maxQuantity,
        cities: [...new Set(g.signals.map((s) => s.city).filter((c): c is string => !!c))],
        coverage,
        matches: matching.length,
        // التكرار أهم شيء، ثم تكرار عبر أيام مختلفة، ثم الحداثة، ثم انعدام البديل.
        score: count * 2 + days + recent * 2 + (coverage === 'none' ? 3 : 0),
      };
    })
    .filter((o): o is Opportunity => !!o)
    .sort((a, b) => b.score - a.score || b.lastSeen.localeCompare(a.lastSeen));
}

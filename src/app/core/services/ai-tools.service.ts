import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, switchMap } from 'rxjs';
import { Category } from '../models';
import { BudgetLineRaw, normalizeBudgetLines } from '../utils/ai-budget.utils';
import { DesignZone, normalizeZones, ZONE_KINDS } from '../utils/ai-layout.utils';
import { normalizeRoomPlan, RoomPlan } from '../utils/ai-room.utils';
import { cleanRiskText, dedupeSteps } from '../utils/risk-planner.utils';
import { normalizeIntent, ShoppingIntent } from '../utils/ai-shopping.utils';
import {
  ContractLine,
  keepAnalysisLanguage,
  normalizeRentOrBuyAnalysis,
  RentOrBuyAnalysis,
} from '../utils/ai-tools.utils';
import { CancellationCheck, reviewContract } from '../utils/contract-review.utils';
import { MAX_CONTRACT_CHARS } from '../utils/contract-text.utils';
import { todayLocal } from '../utils/date.utils';
import { indexesOutsideLanguage, isInLanguage, OutputLang } from '../utils/text-lang.utils';
import { AiService } from './ai.service';
import { AiFeaturesService, categoryList } from './ai-features.service';
import { LanguageService } from './language.service';

/** Follow the language the customer actually used; fall back to the current UI for neutral input. */
export function outputLangFor(text: string, fallback: OutputLang): OutputLang {
  return /[\u0600-\u06ff]/u.test(text) ? 'Arabic' : fallback;
}

/**
 * أدوات الذكاء الاصطناعي في صفحات /ai (ماسح القاعة، الميزانية، المصمم، البحث بالصورة،
 * شراء أم تأجير، العقود، محلل الفعالية). منفصلة عن AiFeaturesService حتى لا تدخل الحزمة الأولى:
 * المساعد العائم يحتاج مساعد التسوق فقط، وهذه لا تُحمَّل إلا مع صفحاتها.
 */
@Injectable({ providedIn: 'root' })
export class AiToolsService {
  private readonly ai = inject(AiService);
  private readonly features = inject(AiFeaturesService);
  private readonly language = inject(LanguageService);

  // ===== (9) ماسح القاعة =====
  static readonly roomSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      placements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            item: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } },
            quantity: { type: 'number' },
            x: { type: 'number' },
            y: { type: 'number' },
            reason: { type: 'string' },
          },
          required: ['item', 'keywords', 'quantity', 'x', 'y', 'reason'],
        },
      },
    },
    required: ['summary', 'placements'],
  };

  /**
   * يحلّل صورة القاعة (Base64 بلا بادئة، مصغّرة) ويقترح مواضع المعدات.
   * الإحداثيات نسبة من الصورة، والكود يرسم العلامات ويجلب منتجات حقيقية لكل قطعة.
   */
  roomPlan(
    imageBase64: string | string[],
    eventType: string,
    guests: number | null,
  ): Observable<RoomPlan> {
    // من فيديو: الإطار الأول هو المشهد الرئيسي، والباقي زوايا أخرى للسياق فقط.
    const images = Array.isArray(imageBase64) ? imageBase64 : [imageBase64];
    const system = [
      'You are an event planner looking at a photo of an empty venue.',
      'Briefly describe the space (size, shape, light, obstacles) in summary (1-2 sentences).',
      'Then suggest up to 8 placements of event equipment that fit THIS space.',
      'For each: item (short name), keywords (2-4 search words in English and Arabic, e.g. "stage", "منصة"),',
      'quantity (whole number), x and y = where it goes in the photo as fractions from 0 to 1',
      '(x: 0 = left edge, 1 = right edge; y: 0 = top, 1 = bottom), and reason (one short sentence).',
      'Only place items on the floor area you can see. Do not output prices.',
      ...(images.length > 1
        ? [
            `You get ${images.length} frames of the same venue from a video. Image 1 is the main view;`,
            'the others are other angles for context. x and y always refer to image 1.',
          ]
        : []),
      this.features.langInstruction(),
    ].join('\n');
    const user = `Event type: ${eventType || 'general event'}. Guests: ${guests ?? 'unknown'}.`;
    return this.ai
      .ask<Parameters<typeof normalizeRoomPlan>[0]>(
        system,
        user,
        AiToolsService.roomSchema,
        images,
        '',
      )
      .pipe(map((raw) => normalizeRoomPlan(raw)));
  }

  // ===== (19) مخطط الميزانية =====
  static readonly budgetSchema = {
    type: 'object',
    properties: {
      advice: { type: 'string' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            itemType: { type: 'string', enum: ['product', 'service', 'venue', 'catering'] },
            item: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } },
            weight: { type: 'number' },
            quantity: { type: 'number' },
            rent: { type: 'boolean' },
            note: { type: 'string' },
          },
          required: ['itemType', 'item', 'keywords', 'weight', 'quantity', 'rent', 'note'],
        },
      },
    },
    required: ['advice', 'lines'],
  };

  /**
   * بنود الميزانية بأوزان نسبية فقط. الكود يحوّل الأوزان إلى مبالغ (allocateProportionally)
   * ويجد منتجات حقيقية أرخص لكل بند. النموذج لا يكتب أي مبلغ.
   */
  budgetLines(
    eventType: string,
    guests: number,
    notes: string,
    categories: Category[],
  ): Observable<{ advice: string; lines: BudgetLineRaw[] }> {
    const lang = outputLangFor(`${eventType}\n${notes}`, this.features.uiLangName());
    const system = [
      // اللغة أولاً: النموذج المحلي الصغير ينجرف للإنجليزية مع Prompt طويل بالإنجليزية.
      `OUTPUT LANGUAGE: ${lang}. The values of "item", "note" and "advice" MUST be written in ${lang}, never in another language. Only "keywords" are bilingual (English and Arabic).`,
      'Plan a practical event budget. Always include the priorities explicitly requested in the notes.',
      'If the customer names priorities, a tight budget, says "only", or says not to exceed the budget, focus on those core needs and do not add venue, catering, photography or decoration unless requested. Otherwise plan the complete event.',
      'Return 4 to 10 distinct budget lines. itemType must be product, service, venue or catering. Do not describe a venue or catering as a product.',
      `For each line: item (short specific name in ${lang}, e.g. a concrete thing, not a bare category), keywords (2-4 search words in English and Arabic),`,
      'weight = relative importance of its cost (e.g. venue setup 5, chairs 3, decoration 2); NOT money,',
      'quantity = how many units for the given number of guests, rent = true unless people usually buy it,',
      `note = one short tip in ${lang} to save money on this line.`,
      'Use these real categories to choose keywords (English / Arabic):',
      categories
        .map((c) => (lang === 'Arabic' ? `${c.nameAr} / ${c.nameEn}` : `${c.nameEn} / ${c.nameAr}`))
        .join('\n'),
      `advice: 1-2 sentences of general advice for this budget, in ${lang}. Never output prices or currency amounts.`,
    ].join('\n');
    const user = `Event type: ${eventType || 'general event'}. Guests: ${guests}. Notes: ${notes || '(none)'}\nRespond in ${lang}.`;
    return this.ai
      .ask<{ advice?: unknown; lines?: unknown[] }>(
        system,
        user,
        AiToolsService.budgetSchema,
        undefined,
        '',
      )
      .pipe(
        map((raw) => ({
          advice: String(raw.advice ?? '').trim(),
          lines: normalizeBudgetLines(raw.lines),
        })),
      );
  }

  // ===== (1) مصمم الفعالية =====
  static readonly designerSchema = {
    type: 'object',
    properties: {
      theme: { type: 'string' },
      colors: { type: 'array', items: { type: 'string' } },
      layout: { type: 'string' },
      tips: { type: 'array', items: { type: 'string' } },
      zones: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            kind: { type: 'string', enum: ZONE_KINDS },
            share: { type: 'number' },
          },
          required: ['name', 'kind', 'share'],
        },
      },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            itemType: { type: 'string', enum: ['product', 'service', 'venue', 'catering'] },
            item: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } },
            weight: { type: 'number' },
            quantity: { type: 'number' },
            rent: { type: 'boolean' },
            note: { type: 'string' },
          },
          required: ['item', 'keywords', 'weight', 'quantity', 'rent', 'note'],
        },
      },
    },
    required: ['theme', 'colors', 'layout', 'tips', 'zones', 'lines'],
  };

  /** فكرة الفعالية وتوزيعها وقائمة احتياجاتها. المنتجات الحقيقية يختارها الكود لكل بند. */
  eventDesign(
    description: string,
    guests: number,
    categories: Category[],
    imageBase64?: string,
    preferences?: {
      eventType: string;
      style: string;
      budget: number | null;
      date?: string | null;
      evening?: boolean;
      rentOnly?: boolean;
    },
  ): Observable<EventDesign> {
    const lang = outputLangFor(
      `${description}\n${preferences?.eventType ?? ''}\n${preferences?.style ?? ''}`,
      this.features.uiLangName(),
    );
    const system = [
      `OUTPUT LANGUAGE: ${lang}. Every customer-facing theme, color name, layout, tip, item and note MUST be in ${lang}. Keywords may be bilingual.`,
      'You are an event designer for a marketplace of event equipment and services.',
      'Respect the supplied event type, preferred style and budget. Prefer simpler or rentable equipment for a limited budget. Do not claim that the budget fits: actual catalogue costs must be checked in the budget planner.',
      imageBase64
        ? 'A photo of the venue is attached: adapt the layout, zones and equipment to what you see (size, light, shape).'
        : '',
      'From the description, propose: theme (one line), colors (3-5 colors, each "name #rrggbb", e.g. "gold #c8a165"),',
      'layout (2-3 sentences on how to arrange the space for the number of guests),',
      'tips (3 short practical tips), zones = 3-6 areas of the floor plan: name, kind',
      '(stage, dance, seating, dining, service, reception or other) and share = percent of the floor area (all shares add up to 100),',
      'and lines = 4-8 things the event needs: equipment, and services such as catering, photography or a venue.',
      'itemType: "product" for equipment, or "service", "venue" or "catering".',
      'For each line: item, keywords (3-5 search words: the item type in English FIRST, then in Arabic, e.g. ["chair", "كرسي"]),',
      'weight (relative importance, not money),',
      'quantity for the number of guests, rent (true unless people usually buy it), note (one short sentence).',
      'Prefer items from these categories (English / Arabic):',
      categories.map((c) => `${c.nameEn} / ${c.nameAr}`).join('\n'),
      'Never output prices.',
      'Quantities must be practical: chairs about one per guest; tables = guests divided by seats per table (8-10), NOT one table per few guests.',
      'Each line is ONE distinct need with a clear item name; never repeat a word ("candles and candles") and never list the same item twice.',
      ...(preferences?.evening
        ? ['The event is in the EVENING/at night: never suggest natural light or daylight; plan artificial lighting.']
        : []),
      ...(preferences?.rentOnly ? ['The customer does NOT want to buy anything: every equipment line must have rent = true.'] : []),
      ...(preferences?.date ? [`The event date is ${preferences.date}; keep it in mind (season, outdoor weather, evening).`] : []),
    ].join('\n');
    return this.ai
      .ask<{
        theme?: unknown;
        colors?: unknown[];
        layout?: unknown;
        tips?: unknown[];
        zones?: unknown[];
        lines?: unknown[];
      }>(
        system,
        `Guests: ${guests}. Description: ${description}. Preferences: ${JSON.stringify(preferences ?? {})}. Respond in ${lang}.`,
        AiToolsService.designerSchema,
        imageBase64 ? [imageBase64] : undefined,
        '',
      )
      .pipe(
        map((raw) => ({
          theme: String(raw.theme ?? '').trim(),
          colors: (raw.colors ?? []).map(String).filter(Boolean).slice(0, 6),
          layout: String(raw.layout ?? '').trim(),
          tips: (raw.tips ?? []).map(String).filter(Boolean).slice(0, 5),
          zones: normalizeZones(raw.zones),
          lines: normalizeBudgetLines(raw.lines),
        })),
      );
  }

  // ===== (11) البحث بالصورة =====
  /** يصف صورة المنتج ويستخرج كلمات بحث وتصنيفاً، ثم يرتّب الكود المنتجات الحقيقية. */
  visualSearch(imageBase64: string, categories: Category[]): Observable<ShoppingIntent> {
    const system = [
      'You look at a photo of event equipment and describe it for a product search.',
      'reply: one short sentence saying what the item is (type, color, material, style).',
      'keywords: 4-8 search words: the item type in English FIRST, then in Arabic (e.g. "chair", "كرسي"), then color/material/style.',
      'categoryIds: ids from this list that match the item (id: English / Arabic); [] if the photo is not event equipment:',
      categoryList(categories),
      'maxPrice and quantity: null. offer: "any".',
      this.features.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<ShoppingIntent>>(
        system,
        'What is this item? Return the search criteria.',
        AiFeaturesService.shoppingSchema,
        [imageBase64],
        '',
      )
      .pipe(map((raw) => normalizeIntent(raw, categories)));
  }

  // ===== (3) شراء أم تأجير؟ =====
  static readonly rentOrBuySchema = {
    type: 'object',
    properties: {
      verdict: { type: 'string' },
      summary: { type: 'string' },
      buyPros: { type: 'array', items: { type: 'string' } },
      buyCons: { type: 'array', items: { type: 'string' } },
      rentPros: { type: 'array', items: { type: 'string' } },
      rentCons: { type: 'array', items: { type: 'string' } },
      tips: { type: 'array', items: { type: 'string' } },
    },
    required: ['verdict', 'summary', 'buyPros', 'buyCons', 'rentPros', 'rentCons', 'tips'],
  };

  static readonly adviceSchema = {
    type: 'object',
    properties: { advice: { type: 'string' } },
    required: ['advice'],
  };

  /** شرح قصير لترتيب أو تقسيم حسبه الكود (المقارنة الذكية ومساعد التوفّر). */
  explainResult(task: string, facts: string): Observable<string> {
    const system = [
      `You explain to an event organizer a result that the platform already computed: ${task}.`,
      'Do NOT change, recompute or invent numbers, names or availability.',
      'Money amounts are in Jordanian dinars. Never state a difference or a sum that is not in the facts.',
      'Write 2-3 short sentences using only the facts given.',
      this.features.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<{ advice?: unknown }>(system, facts, AiToolsService.adviceSchema, undefined, '')
      .pipe(map((raw) => String(raw.advice ?? '').trim()));
  }

  /**
   * تحليل مفصّل لنتيجة محسوبة سلفاً. الأرقام من الكود والنموذج يفسّرها فقط:
   * لا يعيد حسابها ولا يخترع أرقاماً أخرى. اللغة أولاً في الـ Prompt لأن النموذج المحلي ينجرف للإنجليزية.
   */
  rentOrBuyAnalysis(productFacts: string, numbers: string): Observable<RentOrBuyAnalysis> {
    const lang = this.features.uiLangName();
    const system = [
      `OUTPUT LANGUAGE: ${lang}. Every text value you return MUST be written in ${lang}.`,
      'You advise an event organizer whether to rent or buy a piece of equipment.',
      'The numbers were computed exactly by the system. Do NOT recompute them and NEVER invent other numbers; you may quote the given numbers (amounts are in JOD).',
      'verdict: ONE complete sentence (at least 8 words) with the clear recommendation (buy, rent, or rent first then buy).',
      'summary: 3-4 sentences explaining why, using the given cost per use, break-even point and savings.',
      'buyPros, buyCons, rentPros, rentCons: 2-3 short concrete points each, grounded in the product facts',
      '(storage space, maintenance, transport, resale value, changing styles, deposit, availability, setup).',
      'If an option is not available for this product, return an empty list for its pros and cons.',
      'tips: 2-4 practical tips for this exact case (when to switch, how to save, what to check before booking).',
      this.features.langInstruction(),
    ].join('\n');
    const ask = (strict: boolean) =>
      this.ai
        .ask<Partial<Record<keyof RentOrBuyAnalysis, unknown>>>(
          strict
            ? `${system}\nSTRICT: use ONLY ${lang} script. No Chinese, Cyrillic or words from any other language.`
            : system,
          `${productFacts}\n${numbers}\nRespond in ${lang}.`,
          AiToolsService.rentOrBuySchema,
        )
        .pipe(map((raw) => keepAnalysisLanguage(normalizeRentOrBuyAnalysis(raw), lang)));
    // رد فيه كلمات بلغة أخرى: نعيد الطلب مرة بتعليمات أشد، ونحتفظ بالأفضل.
    return ask(false).pipe(
      switchMap((first) =>
        first.dropped
          ? ask(true).pipe(
              map((second) => (second.dropped ? first : second).analysis),
              catchError(() => of(first.analysis)),
            )
          : of(first.analysis),
      ),
    );
  }

  // ===== (7) محلل العقود والعروض =====
  static readonly contractSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            description: { type: 'string' },
            amount: { type: ['number', 'null'] },
            kind: { type: 'string', enum: ['item', 'discount', 'subtotal', 'payable', 'deposit'] },
          },
          required: ['description', 'amount'],
        },
      },
      statedTotal: { type: ['number', 'null'] },
      hiddenCosts: { type: 'array', items: { type: 'string' } },
      risks: { type: 'array', items: { type: 'string' } },
      cancellation: { type: 'string' },
      missing: { type: 'array', items: { type: 'string' } },
      highlights: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            quote: { type: 'string' },
            kind: { type: 'string', enum: ['cost', 'risk'] },
          },
          required: ['quote', 'kind'],
        },
      },
    },
    required: [
      'highlights',
      'summary',
      'lines',
      'statedTotal',
      'hiddenCosts',
      'risks',
      'cancellation',
      'missing',
    ],
  };

  /** يستخرج البنود والمبالغ كما وردت في النص، والتكاليف المخفية والمخاطر. الكود يتحقق من المجموع. */
  contractAnalysis(text: string): Observable<ContractAnalysis> {
    return this.runContractAnalysis(text.slice(0, MAX_CONTRACT_CHARS), 'text');
  }

  /** ملف ممسوح ضوئياً أو صورة: نموذج الرؤية يقرأ الصفحات ويحلّلها. لا نص حرفي لتمييزه. */
  contractAnalysisFromImages(imagesBase64: string[]): Observable<ContractAnalysis> {
    return this.runContractAnalysis(
      'Read the contract or quote in the attached image(s) and analyze it.',
      'images',
      imagesBase64,
    );
  }

  private runContractAnalysis(
    text: string,
    source: 'text' | 'images',
    images?: string[],
  ): Observable<ContractAnalysis> {
    const system = [
      'You review a contract or price quote for event services or equipment on behalf of the customer.',
      'Extract ONLY what is written in the document. Never invent amounts.',
      'summary: 2 sentences. lines: every amount written in the document, each with amount as a number exactly as written (null if not stated) and kind: item (a priced good or service), discount, subtotal (a total of items), payable (amount due / to pay now / grand total) or deposit (refundable deposit or security). A total is never an item.',
      'statedTotal: the total written in the document, or null.',
      'hiddenCosts: fees or conditions that may add cost (delivery, overtime, damage, taxes, deposits).',
      'risks: unclear or unfair terms for the customer.',
      'cancellation: restate the cancellation terms faithfully, or "not stated" (translated). Keep the exact condition: "less than 48 hours before" means a cancellation made within the last 48 hours, never "48 hours before". A percentage charged is a fee the customer pays, not a refund. Never mention a refund the cancellation sentence does not state.',
      'missing: important things a good contract should state but this one does not (time, quantities, deposit refund, liability). Never list something the document states: if it gives the event date, the date is not missing (the time may still be).',
      source === 'text'
        ? 'highlights: for each hidden cost or risky term, copy the exact words from the text (3-15 words, verbatim, in the ORIGINAL language, never translated) as quote, with kind "cost" or "risk".'
        : 'highlights: return an empty list.',
      this.features.langInstruction(),
      'Exception: highlights.quote is never translated.',
    ].join('\n');
    return this.ai
      .ask<Partial<ContractAnalysis> & { lines?: unknown[] }>(
        system,
        text,
        AiToolsService.contractSchema,
        images,
        '',
      )
      .pipe(
        map((raw): ContractAnalysis => ({
          summary: String(raw.summary ?? '').trim(),
          lines: (raw.lines ?? [])
            .map((l) => l as { description?: unknown; amount?: unknown })
            .filter((l) => String(l?.description ?? '').trim())
            .slice(0, 30)
            .map((l) => ({
              description: String(l.description).trim(),
              amount: typeof l.amount === 'number' && Number.isFinite(l.amount) ? l.amount : null,
              kind: (l as { kind?: ContractLine['kind'] }).kind,
            })),
          statedTotal:
            typeof raw.statedTotal === 'number' && Number.isFinite(raw.statedTotal)
              ? raw.statedTotal
              : null,
          hiddenCosts: (raw.hiddenCosts ?? []).map(String).filter(Boolean).slice(0, 10),
          risks: (raw.risks ?? []).map(String).filter(Boolean).slice(0, 10),
          cancellation: String(raw.cancellation ?? '').trim(),
          missing: (raw.missing ?? []).map(String).filter(Boolean).slice(0, 10),
          highlights: ((raw as { highlights?: unknown[] }).highlights ?? [])
            .map((h) => h as { quote?: unknown; kind?: unknown })
            .filter((h) => String(h?.quote ?? '').trim().length >= 3)
            .slice(0, 20)
            .map((h) => ({
              quote: String(h.quote).trim(),
              kind: h.kind === 'risk' ? ('risk' as const) : ('cost' as const),
            })),
        })),
        switchMap((a) => this.localizeContract(a)),
        // التدقيق بعد الترجمة: يطابق النواقص والإلغاء بلغة الواجهة مع نص العقد.
        map((a) => reviewContract(a, source === 'text' ? text : null, todayLocal())),
      );
  }

  /**
   * النموذج الصغير ينسخ لغة العقد في الملخص والملاحظات (عقد إنجليزي وواجهة عربية).
   * ما ليس بلغة الواجهة يُترجَم في طلب ثانٍ قصير. فشل الترجمة لا يُسقط التحليل. الاقتباسات لا تُترجَم.
   */
  private localizeContract(a: ContractAnalysis): Observable<ContractAnalysis> {
    const lang: OutputLang = this.language.lang() === 'ar' ? 'Arabic' : 'English';
    const texts = [a.summary, a.cancellation, ...a.hiddenCosts, ...a.risks, ...a.missing];
    const bad = indexesOutsideLanguage(texts, lang);
    if (!bad.length) return of(a);
    const system = [
      `OUTPUT LANGUAGE: ${lang}. You translate short notes about a contract into ${lang}.`,
      'Keep numbers, names and currency codes such as JOD or USD exactly as written: never translate or transliterate a currency code. Return one translation per input, in the same order and count.',
    ].join('\n');
    return this.ai
      .ask<{ items?: unknown[] }>(
        system,
        // رمز العملة يُكتب بالعربية قبل الترجمة، وإلا ترجمه النموذج الصغير لعملة أخرى («دينار جزائري»).
        JSON.stringify(bad.map((i) => (lang === 'Arabic' ? texts[i].replace(/\bJOD\b/g, 'دينار أردني') : texts[i]))),
        { type: 'object', properties: { items: { type: 'array', items: { type: 'string' } } }, required: ['items'] },
      )
      .pipe(
        map((r) => {
          const items = (r.items ?? []).map(String);
          if (items.length !== bad.length) return a;
          const next = [...texts];
          bad.forEach((i, k) => {
            if (items[k].trim() && isInLanguage(items[k], lang)) next[i] = items[k].trim();
          });
          const [summary, cancellation] = next;
          let at = 2;
          const take = (n: number) => next.slice(at, (at += n));
          return {
            ...a,
            summary,
            cancellation,
            hiddenCosts: take(a.hiddenCosts.length),
            risks: take(a.risks.length),
            missing: take(a.missing.length),
          };
        }),
        catchError(() => of(a)),
      );
  }

  // ===== (8) محلل الفعالية =====
  static readonly layoutSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      zones: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            kind: { type: 'string', enum: ZONE_KINDS },
            share: { type: 'number' },
          },
          required: ['name', 'kind', 'share'],
        },
      },
      tips: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'zones', 'tips'],
  };

  /**
   * محسّن التوزيع المستقل (الميزة 17): النموذج يقترح المناطق ونسبها ونصائح الحركة فقط،
   * والكود يرسم المخطط ويحسب السعة الفعلية (layoutRoom).
   */
  layoutAdvice(input: {
    eventType: string;
    guests: number;
    width: number;
    length: number;
    notes: string;
  }): Observable<LayoutAdvice> {
    const system = [
      'You optimize the floor layout of an event venue. The room is a rectangle; the entrance is in the middle of the back wall.',
      'zones: 3-6 areas with name, kind (stage, dance, seating, dining, service, reception or other) and share = percent of the floor area (shares add up to 100).',
      'Give seating or dining enough share for the guests; round tables seat 8 and need about 3.9 m by 3.9 m each including chairs and walkway.',
      'summary: 1-2 sentences on the idea of the layout. tips: 3-5 short tips on guest flow, sight lines to the stage, service routes and emergency exits.',
      'Do not output prices or invent the room features.',
      this.features.langInstruction(),
    ].join('\n');
    const user = `Event type: ${input.eventType}. Guests: ${input.guests}. Room: ${input.width} m wide, ${input.length} m long.${input.notes ? ` Notes: ${input.notes.slice(0, 400)}` : ''}`;
    return this.ai
      .ask<{ summary?: unknown; zones?: unknown[]; tips?: unknown[] }>(
        system,
        user,
        AiToolsService.layoutSchema,
        undefined,
        '',
      )
      .pipe(
        map((raw) => ({
          summary: String(raw.summary ?? '').trim(),
          zones: normalizeZones(raw.zones),
          tips: (raw.tips ?? [])
            .map((t) => String(t).trim())
            .filter(Boolean)
            .slice(0, 5),
        })),
      );
  }

  static readonly riskSchema = {
    type: 'object',
    properties: {
      plans: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' } },
          },
          required: ['id', 'steps'],
        },
      },
      extra: {
        type: 'array',
        items: {
          type: 'object',
          properties: { risk: { type: 'string' }, plan: { type: 'string' } },
          required: ['risk', 'plan'],
        },
      },
    },
    required: ['plans', 'extra'],
  };

  /**
   * خطط بديلة للمخاطر التي اكتشفها الكود (risk-planner.utils). النموذج لا يغيّر المخاطر ولا شدتها؛
   * يكتب خطوات لكل معرّف موجود فقط، ومخاطر إضافية قليلة إن رآها. [الدليل: الميزة 20]
   */
  riskPlans(
    context: string,
    riskLines: string[],
    ids: string[],
    when: { eventDate: string; daysLeft: number | null } = { eventDate: '', daysLeft: null },
  ): Observable<RiskPlans> {
    const system = [
      'You are an event risk and contingency planner. The risks below were detected from real data; do not change them.',
      'plans: for each risk id, 2-3 short, concrete contingency steps the organizer can do now (backup supplier, confirm dates, buffer time, indoor fallback...).',
      'extra: at most 2 additional realistic risks for this event type that are not already listed, each with a one-sentence plan.',
      'Do not invent prices, suppliers, names or weather forecasts.',
      'Each step must be specific (what, how many, by which date) and different from the other steps; do not repeat "check availability" in several steps.',
      'When a step has a deadline, write the explicit date (YYYY-MM-DD) from the facts. Never write "tomorrow" or "the next day" unless the event is exactly 1 day away.',
      'Never mention risk ids (R1, R2…) or severity labels (low/medium/high) in any text; ids go only in the id field.',
      this.features.langInstruction(),
    ].join('\n');
    const user = [
      context,
      when.eventDate ? `Event date: ${when.eventDate}. Days left until the event: ${when.daysLeft ?? 'unknown'}.` : '',
      '',
      'Detected risks:',
      ...(riskLines.length ? riskLines : ['none']),
    ].join('\n');
    const known = new Set(ids);
    return this.ai.ask<Partial<RiskPlansRaw>>(system, user, AiToolsService.riskSchema, undefined, '').pipe(
      map((raw) => {
        const plans = new Map<string, string[]>();
        for (const p of raw.plans ?? []) {
          const id = String(p?.id ?? '').trim();
          const steps = dedupeSteps(
            (p?.steps ?? [])
              .map((x) => cleanRiskText(String(x), when.eventDate, when.daysLeft))
              .filter(Boolean),
          ).slice(0, 4);
          if (known.has(id) && steps.length && !plans.has(id)) plans.set(id, steps);
        }
        const extra = (raw.extra ?? [])
          .map((x) => ({
            risk: cleanRiskText(String(x?.risk ?? ''), when.eventDate, when.daysLeft),
            plan: cleanRiskText(String(x?.plan ?? ''), when.eventDate, when.daysLeft),
          }))
          // لا توجد بيانات طقس حية، فلا نعرض «توقعات» يختلقها النموذج
          .filter((x) => x.risk && x.plan && !/forecast|توقعات الطقس|النشرة الجوية/i.test(x.risk))
          .slice(0, 2);
        return { plans, extra };
      }),
    );
  }

  static readonly greenSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      ideas: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, detail: { type: 'string' } },
          required: ['title', 'detail'],
        },
      },
      greenKeywords: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'ideas', 'greenKeywords'],
  };

  /**
   * مستشار الاستدامة (الميزة 18): المؤشرات يحسبها الكود (greenMetrics)، والنموذج يكتب
   * أفكاراً عملية لتقليل الهدر مبنية عليها، وكلمات بحث لمنتجات قابلة لإعادة الاستخدام.
   */
  sustainabilityAdvice(eventFacts: string, metricFacts: string): Observable<GreenAdvice> {
    const system = [
      'You are a sustainability advisor for an event organizer on an equipment rental and services marketplace.',
      'The metrics below were computed exactly from the real orders, rentals and bookings; rely on them and do not invent other numbers (no carbon figures).',
      'summary: 1-2 sentences on how green the plan is now.',
      'ideas: 3-5 concrete ideas, most impactful first, each with a short title and one or two sentences of detail:',
      'rent instead of buy, fewer separate deliveries by grouping suppliers, local suppliers, reusable or digital decor and invitations, less food waste, leftover donation.',
      'greenKeywords: 3-6 short product search words (single nouns, in the event language and English) for reusable or rentable items that support the ideas.',
      this.features.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<{
        summary?: unknown;
        ideas?: { title?: unknown; detail?: unknown }[];
        greenKeywords?: unknown[];
      }>(system, `${eventFacts}\n${metricFacts}`, AiToolsService.greenSchema, undefined, '')
      .pipe(
        map((raw) => ({
          summary: String(raw.summary ?? '').trim(),
          ideas: (raw.ideas ?? [])
            .map((x) => ({
              title: String(x?.title ?? '').trim(),
              detail: String(x?.detail ?? '').trim(),
            }))
            .filter((x) => x.title)
            .slice(0, 5),
          greenKeywords: (raw.greenKeywords ?? [])
            .map((k) => String(k).trim())
            .filter((k) => k.length > 1)
            .slice(0, 6),
        })),
      );
  }

  static readonly analyzerSchema = {
    type: 'object',
    properties: {
      feasibility: { type: 'string', enum: ['good', 'risky', 'critical'] },
      summary: { type: 'string' },
      risks: { type: 'array', items: { type: 'string' } },
      suggestions: { type: 'array', items: { type: 'string' } },
      sustainability: { type: 'array', items: { type: 'string' } },
      greenKeywords: { type: 'array', items: { type: 'string' } },
    },
    required: ['feasibility', 'summary', 'risks', 'suggestions', 'sustainability', 'greenKeywords'],
  };

  /** الجدوى والمخاطر والاستدامة، مبنية على أرقام يحسبها الكود (eventMetrics + الميزانية). */
  eventAnalysis(facts: string): Observable<EventAnalysis> {
    const system = [
      'You analyze an event plan for an organizer. The facts below were computed exactly; rely on them.',
      'feasibility: "good", "risky" or "critical" (time left, budget per guest, unfinished tasks, unmet requirements).',
      'summary: 2 sentences. risks: 3-5 concrete risks. suggestions: 3-5 concrete next steps.',
      'sustainability: 2-4 ideas to reduce waste (rent instead of buy, reusable decor, local suppliers...).',
      'greenKeywords: 3-6 short product search words (single nouns, in the event language and English) for reusable or rentable items that support these ideas.',
      'Do not invent prices.',
      this.features.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<EventAnalysis>>(system, facts, AiToolsService.analyzerSchema, undefined, '')
      .pipe(
        map((raw) => ({
          feasibility:
            raw.feasibility === 'good' || raw.feasibility === 'critical'
              ? raw.feasibility
              : 'risky',
          summary: String(raw.summary ?? '').trim(),
          risks: (raw.risks ?? []).map(String).filter(Boolean).slice(0, 6),
          suggestions: (raw.suggestions ?? []).map(String).filter(Boolean).slice(0, 6),
          sustainability: (raw.sustainability ?? []).map(String).filter(Boolean).slice(0, 5),
          greenKeywords: (raw.greenKeywords ?? [])
            .map((k) => String(k).trim())
            .filter((k) => k.length > 1)
            .slice(0, 6),
        })),
      );
  }
}

export interface EventDesign {
  theme: string;
  colors: string[];
  layout: string;
  tips: string[];
  /** مناطق المخطط ونسبها (الكود يحوّلها لمخطط بالأمتار). */
  zones: DesignZone[];
  lines: BudgetLineRaw[];
}

export interface ContractAnalysis {
  summary: string;
  lines: ContractLine[];
  statedTotal: number | null;
  hiddenCosts: string[];
  risks: string[];
  cancellation: string;
  missing: string[];
  /** مقتطفات حرفية من النص لتمييزها (الكود يتحقق من وجودها في النص). */
  highlights: ContractHighlight[];
  /** شرط الإلغاء مقابل نص العقد (يضيفه الكود). */
  cancellationCheck?: CancellationCheck;
}

export interface ContractHighlight {
  quote: string;
  kind: 'cost' | 'risk';
}

export interface GreenAdvice {
  summary: string;
  ideas: { title: string; detail: string }[];
  greenKeywords: string[];
}

export interface LayoutAdvice {
  summary: string;
  zones: DesignZone[];
  tips: string[];
}

interface RiskPlansRaw {
  plans: { id: string; steps: string[] }[];
  extra: { risk: string; plan: string }[];
}

export interface RiskPlans {
  /** خطوات الخطة لكل معرّف خطر (R1 ...). */
  plans: Map<string, string[]>;
  extra: { risk: string; plan: string }[];
}

export interface EventAnalysis {
  feasibility: 'good' | 'risky' | 'critical';
  summary: string;
  risks: string[];
  suggestions: string[];
  sustainability: string[];
  /** كلمات بحث لمنتجات تدعم أفكار الاستدامة (الكود يطابقها مع منتجات حقيقية). */
  greenKeywords: string[];
}

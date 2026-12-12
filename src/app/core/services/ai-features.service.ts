import { inject, Injectable } from '@angular/core';
import { map, Observable, of, throwError } from 'rxjs';
import { Booking, Category, EventScheduleItem } from '../models';
import { todayLocal } from '../utils/date.utils';
import {
  buildScheduleSkeleton,
  composeSchedule,
  ScheduleRequest,
} from '../utils/ai-schedule.utils';
import {
  AvailabilityRequest,
  normalizeAvailabilityRequest,
  resolveAvailabilityRelativeDate,
} from '../utils/ai-availability.utils';
import { normalizeArabicMonths, resolveWeekdays } from '../utils/ai-chat-dates.utils';
import { COMPARE_FOCUSES, CompareCriteria, normalizeCriteria } from '../utils/ai-compare.utils';
import {
  forcedSupportTopics,
  normalizeTopics,
  SUPPORT_TOPICS,
  SupportConstants,
  SupportTopic,
  TOPIC_HINTS,
} from '../utils/ai-support.utils';
import { ACCEPT_HOURS } from '../utils/delivery.utils';
import { normalizeSellerDraft, SellerDraft } from '../utils/ai-seller.utils';
import { normalizeIntent, ShoppingIntent } from '../utils/ai-shopping.utils';
import { normalizeFormFill, resolveRelativeDate, VoiceFieldSpec } from '../utils/voice-fill.utils';
import { AiError, AiService } from './ai.service';
import { CHANGE_PAYMENT_HOURS, normalizeSuggestion } from './booking-change.service';
import { ChangeSuggestion } from './chat.service';
import { LanguageService } from './language.service';
import { DAMAGE_PERCENT } from './pricing.service';
import {
  AUTO_COMPLETE_DAYS,
  MIN_PAYMENT_WINDOW_HOURS,
  ORDER_PAYMENT_HOURS,
} from './request-flow.service';

interface RawChatIntent {
  intent: ChangeSuggestion['intent'];
  hours: number | null;
  guests: number | null;
  date: string | null;
}

/** ثوابت النظام الحقيقية التي تُبنى منها حقائق الدعم، فلا تنحرف عن الكود. */
export const SUPPORT_CONSTANTS: SupportConstants = {
  orderPaymentHours: ORDER_PAYMENT_HOURS,
  acceptHours: ACCEPT_HOURS,
  autoCompleteDays: AUTO_COMPLETE_DAYS,
  changePaymentHours: CHANGE_PAYMENT_HOURS,
  minPaymentWindowHours: MIN_PAYMENT_WINDOW_HOURS,
  damagePercent: {
    minor: DAMAGE_PERCENT.minor,
    moderate: DAMAGE_PERCENT.moderate,
    severe: DAMAGE_PERCENT.severe,
  },
};

/** قائمة التصنيفات المختصرة التي تُرسَل للنموذج ليختار منها (لا نرسل كل المنتجات). */
export function categoryList(categories: Category[]): string {
  return categories.map((c) => `${c.id}: ${c.nameEn} / ${c.nameAr}`).join('\n');
}

/**
 * كل الـ Prompts والـ Schemas هنا، لا داخل المكوّنات. [الدليل: ملاحظات عملية]
 * الـ Prompts بالإنجليزية، مع طلب كتابة النصوص الموجّهة للمستخدم بلغة الواجهة.
 */
@Injectable({ providedIn: 'root' })
export class AiFeaturesService {
  private readonly ai = inject(AiService);
  private readonly language = inject(LanguageService);

  /** جملة تُضاف لكل Prompt حتى يكتب النموذج للمستخدم بلغة الواجهة. */
  langInstruction(): string {
    const name = this.language.lang() === 'ar' ? 'Arabic' : 'English';
    return (
      `OUTPUT LANGUAGE: ${name}. Write every user-facing text value (reply, explanations, titles, names, notes, tips, advice) in ${name}. ` +
      'Search keywords, ids and enum values are exempt: follow the keyword rules above.'
    );
  }

  /** لغة الواجهة الحالية، لتوجيه النموذج في رسالة المستخدم. */
  uiLangName(): 'Arabic' | 'English' {
    return this.language.lang() === 'ar' ? 'Arabic' : 'English';
  }

  // ===== (6) مساعد التسوق =====
  static readonly shoppingSchema = {
    type: 'object',
    properties: {
      reply: { type: 'string' },
      categoryIds: { type: 'array', items: { type: 'string' } },
      keywords: { type: 'array', items: { type: 'string' } },
      maxPrice: { type: ['number', 'null'] },
      offer: { type: 'string', enum: ['sale', 'rent', 'any'] },
      quantity: { type: ['number', 'null'] },
    },
    required: ['reply', 'categoryIds', 'keywords', 'maxPrice', 'offer', 'quantity'],
  };

  /** مثل shoppingSchema مع بنود الفعالية الكاملة (needs) لمساعد الدردشة. */
  static readonly shoppingNeedsSchema = {
    type: 'object',
    properties: {
      ...AiFeaturesService.shoppingSchema.properties,
      needs: {
        type: 'array',
        items: {
          type: 'object',
          properties: { en: { type: 'string' }, ar: { type: 'string' } },
          required: ['en', 'ar'],
        },
      },
    },
    required: [...AiFeaturesService.shoppingSchema.required, 'needs'],
  };

  private static readonly shoppingRules = [
    'Choose categoryIds ONLY from this list (id: English / Arabic):',
  ];

  shoppingIntent(
    message: string,
    categories: Category[],
    previous: ShoppingIntent | null = null,
  ): Observable<ShoppingIntent> {
    const system = [
      'You are a shopping assistant for an event equipment, services, venues and catering marketplace (sale, rental and booking).',
      'Extract search criteria from the user message. Do NOT invent products or prices.',
      ...AiFeaturesService.shoppingRules,
      categoryList(categories),
      'keywords: short search words in BOTH English and Arabic when possible.',
      'maxPrice: a number in JOD ONLY if the user gave a price per single item ("under 5 JOD a chair"). A total budget for the whole order ("my budget is 300", "ميزانيتي 300") is NOT maxPrice: use null.',
      'offer: "rent" if they want to rent, "sale" if they want to buy, otherwise "any".',
      'quantity: how many items they need (or the number of guests for a whole event), or null. Arabic digits (١٠٠) are numbers too.',
      'needs: ONLY when the user wants to prepare a whole event or party (birthday, wedding, graduation, conference...) without naming one single item:',
      'list 3-7 typical equipment items that event needs, each as {"en": one English word, "ar": one Arabic word}',
      '(for example chairs, tables, lighting, sound system, decoration, tent, stage). Otherwise needs = [].',
      'reply: one short friendly sentence in your own words saying what you will search for (do not repeat the user message). Reply in the same language the user wrote in.',
      'In reply NEVER claim that something is available, in stock or free on a date, and never state or promise prices, totals or delivery costs: the system checks and shows them.',
      'Example: "I need 100 gold chairs to rent under 5 JOD a day" ->',
      '{"categoryIds":[<id of Chairs>],"keywords":["chair","gold","كرسي","ذهبي"],"maxPrice":5,"offer":"rent","quantity":100,"needs":[],"reply":"..."}',
      'Example: "جهزلي حفلة عيد ميلاد ل 30 شخص" ->',
      '{"categoryIds":[],"keywords":["party","حفلة"],"maxPrice":null,"offer":"any","quantity":30,"needs":[{"en":"chair","ar":"كرسي"},{"en":"table","ar":"طاولة"},{"en":"lighting","ar":"إضاءة"},{"en":"speaker","ar":"سماعات"},{"en":"balloon","ar":"بالون"}],"reply":"..."}',
      previous
        ? `Previous search in this conversation: ${JSON.stringify({ ...previous, reply: undefined })}. ` +
          'If the new message refines it (cheaper, a different quantity, color, rent or buy), return the full updated criteria. If it asks for something unrelated, ignore the previous search. "Cheaper" means a maxPrice lower than before.'
        : '',
    ].join('\n');
    return this.ai
      .ask<Partial<ShoppingIntent>>(system, message, AiFeaturesService.shoppingNeedsSchema)
      .pipe(map((raw) => normalizeIntent(raw, categories)));
  }

  /**
   * صورة أو إطارات فيديو أرسلها العميل في الدردشة (مع نصه إن وُجد): يصف ما فيها ويستخرج
   * معايير البحث. لا منتجات من النموذج: الكود يرتّب المنتجات الحقيقية.
   */
  mediaShoppingIntent(
    imagesBase64: string[],
    note: string,
    categories: Category[],
  ): Observable<ShoppingIntent> {
    const system = [
      'A customer of an event equipment marketplace sent photo(s) (possibly frames of one video) in the chat, maybe with a message.',
      'If the photo shows an item, describe it for a product search. If it shows a venue or a party setup, list the equipment visible in "needs".',
      'reply: one short friendly sentence saying what you see and what you will look for.',
      'keywords: 3-8 search words: the main item type in English FIRST, then in Arabic, then color/material/style.',
      ...AiFeaturesService.shoppingRules,
      categoryList(categories),
      'needs: for a scene with several items, 2-6 items as {"en","ar"} single words; else [].',
      'maxPrice and quantity: from the message only, else null. offer: from the message, else "any".',
      'The customer message has priority over the photo.',
    ].join('\n');
    const user = note.trim() || 'What is in this photo? Return the search criteria.';
    return this.ai
      .ask<Partial<ShoppingIntent>>(
        system,
        user,
        AiFeaturesService.shoppingNeedsSchema,
        imagesBase64,
      )
      .pipe(map((raw) => normalizeIntent(raw, categories)));
  }

  // ===== قراءة فاتورة مناسبة سابقة =====
  static readonly invoiceSchema = {
    type: 'object',
    properties: {
      title: { type: ['string', 'null'] },
      guests: { type: ['number', 'null'] },
      city: { type: ['string', 'null'] },
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            quantity: { type: 'number' },
            kind: { type: 'string', enum: ['buy', 'rent'] },
            unitPrice: { type: ['number', 'null'] },
          },
          required: ['name', 'quantity', 'kind', 'unitPrice'],
        },
      },
    },
    required: ['title', 'guests', 'city', 'items'],
  };

  /**
   * يستخرج بنود فاتورة مناسبة سابقة (صورة أو نص ملصوق): اسم كل بند وكميته وهل كان
   * شراءً أو إيجاراً، وعدد الحضور والمدينة إن ذُكرا. لا يخترع بنوداً غير موجودة.
   */
  invoiceItems(
    imagesBase64: string[],
    text: string,
  ): Observable<{
    title: string | null;
    guests: number | null;
    city: string | null;
    items: { name: string; quantity: number; kind: 'buy' | 'rent'; unitPrice: number | null }[];
  }> {
    const system = [
      'You read an invoice or quote from a past event (conference, wedding, party) for event equipment and services.',
      'Extract every equipment line item: name (as written, keep the original language), quantity (number of units, not price), kind = rent if it was rented/hired (rental days, "إيجار", "hire") else buy, unitPrice per unit if shown else null.',
      'Skip totals, taxes, delivery fees, discounts and payment lines. Also return title, number of attendees/guests and city if written, else null.',
      'Never invent items that are not on the invoice.',
    ].join('\n');
    return this.ai
      .ask<{
        title?: unknown;
        guests?: unknown;
        city?: unknown;
        items?: { name?: unknown; quantity?: unknown; kind?: unknown; unitPrice?: unknown }[];
      }>(system, text.trim() || 'Read the attached invoice.', AiFeaturesService.invoiceSchema, imagesBase64.length ? imagesBase64 : undefined)
      .pipe(
        map((raw) => ({
          title: typeof raw?.title === 'string' && raw.title.trim() ? raw.title.trim() : null,
          guests: typeof raw?.guests === 'number' && raw.guests > 0 ? Math.round(raw.guests) : null,
          city: typeof raw?.city === 'string' && raw.city.trim() ? raw.city.trim() : null,
          items: (Array.isArray(raw?.items) ? raw.items : [])
            .filter((i) => typeof i?.name === 'string' && i.name.trim())
            .map((i) => ({
              name: String(i.name).trim().slice(0, 120),
              quantity: Math.max(1, Math.min(5000, Math.round(Number(i.quantity) || 1))),
              kind: i.kind === 'rent' ? ('rent' as const) : ('buy' as const),
              unitPrice: typeof i.unitPrice === 'number' && i.unitPrice > 0 ? i.unitPrice : null,
            }))
            .slice(0, 40),
        })),
      );
  }

  // ===== مراجعة السلة بالذكاء الاصطناعي =====
  static readonly cartReviewSchema = {
    type: 'object',
    properties: { notes: { type: 'array', items: { type: 'string' } } },
    required: ['notes'],
  };

  /**
   * مراجعة أعمق للسلة: تعارض أو تكرار أو نقص واضح لا تكشفه القواعد (مثل بروجكتر بلا شاشة
   * عرض، أو إيجار خيمة بلا إضاءة لمناسبة ليلية). يرجع حتى 4 ملاحظات قصيرة، أو [] إن كانت سليمة.
   */
  cartReview(
    items: { name: string; quantity: number; kind: string; period?: string }[],
  ): Observable<string[]> {
    const ar = this.language.lang() === 'ar';
    const system = [
      'You review an event equipment shopping cart before payment.',
      'Point out ONLY real problems: duplicates (an item already included in a bundle/set in the cart), conflicting items, clearly wrong quantities relative to each other, or an obviously missing companion item.',
      'Each note is ONE full sentence that names the item(s) AND explains the problem and what to do, e.g. "The sound system already includes two microphones, so the 2 extra wireless microphones may be unnecessary."',
      'Never just repeat an item line. Up to 4 notes. If there is no real problem return an empty list. Never invent prices.',
      this.langInstruction(),
    ].join('\n');
    const user = items
      .map((i) => `- ${i.name} × ${i.quantity} (${i.kind}${i.period ? `, ${i.period}` : ''})`)
      .join('\n');
    return this.ai
      .ask<{ notes?: unknown[] }>(system, user, AiFeaturesService.cartReviewSchema)
      .pipe(
        map((raw) =>
          (Array.isArray(raw?.notes) ? raw.notes : [])
            .filter((n): n is string => typeof n === 'string' && !!n.trim())
            // ملاحظة حقيقية جملة كاملة، لا تكرار لسطر «اسم × كمية».
            .filter((n) => n.trim().split(/\s+/).length >= 6 && !/×\s*\d+\s*$/.test(n.trim()))
            .slice(0, 4),
        ),
      );
  }

  // ===== فرص السوق للمورّدين =====
  static readonly marketInsightSchema = {
    type: 'object',
    properties: {
      insights: {
        type: 'array',
        items: {
          type: 'object',
          properties: { i: { type: 'number' }, idea: { type: 'string' } },
          required: ['i', 'idea'],
        },
      },
    },
    required: ['insights'],
  };

  /**
   * لكل فرصة: جملة عملية لمورّد معدات وفعاليات (ماذا يضيف، ولمن). الأرقام تأتي من الكود،
   * والنموذج يقترح فقط ولا يخترع أرقاماً.
   */
  marketInsights(
    items: { label: string; variants: string[]; count: number; coverage: string; maxQuantity: number }[],
  ): Observable<Map<number, string>> {
    const ar = this.language.lang() === 'ar';
    const system = [
      'You advise event equipment rental companies and event service providers on what to add to their catalog.',
      'Each line is something customers searched or asked for on the platform but did not find (coverage none) or found too little of (coverage weak).',
      'For each line write ONE short practical sentence: what product or service to add, a typical use (e.g. conferences, weddings) and a concrete tip (rent vs sale, bundle, quantity).',
      'Do not invent statistics or prices. Return insights with i = the line number.',
      `${this.langInstruction()} ${ar ? 'Use a professional, Levantine-friendly tone.' : ''}`,
    ].join('\n');
    const user = items
      .map(
        (o, i) =>
          `${i}. "${o.label}"${o.variants.length ? ` (also: ${o.variants.join('; ')})` : ''} | requests: ${o.count} | coverage: ${o.coverage}${o.maxQuantity ? ` | largest quantity asked: ${o.maxQuantity}` : ''}`,
      )
      .join('\n');
    return this.ai
      .ask<{ insights?: { i?: number; idea?: string }[] }>(
        system,
        user,
        AiFeaturesService.marketInsightSchema,
      )
      .pipe(
        map((raw) => {
          const out = new Map<number, string>();
          for (const x of Array.isArray(raw?.insights) ? raw.insights : []) {
            if (typeof x?.i === 'number' && typeof x.idea === 'string' && x.idea.trim()) {
              out.set(x.i, x.idea.trim());
            }
          }
          return out;
        }),
      );
  }

  // ===== ملخص آراء الناس قبل الدفع =====
  static readonly reviewDigestSchema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      pros: { type: 'array', items: { type: 'string' } },
      cons: { type: 'array', items: { type: 'string' } },
    },
    required: ['summary', 'pros', 'cons'],
  };

  /**
   * يلخّص تعليقات العملاء الحقيقية عن منتج: جملة عامة، وحتى 3 إيجابيات و3 سلبيات مذكورة فعلاً.
   * المتوسط والعدد يحسبهما الكود، والنموذج لا يخترع آراء غير موجودة في التعليقات.
   */
  reviewDigest(
    itemName: string,
    reviews: { rating: number; comment: string }[],
  ): Observable<{ summary: string; pros: string[]; cons: string[] }> {
    const system = [
      'You summarize real customer reviews of one event equipment item for a buyer who is about to pay.',
      'summary: one or two short sentences on what people think overall (quality, condition, delivery, value).',
      'pros: up to 3 short points that reviewers actually praised. cons: up to 3 short points they actually complained about; [] if none.',
      'Use ONLY what the reviews say. Do not invent opinions, numbers or names.',
      this.langInstruction(),
    ].join('\n');
    const user = [
      `Item: ${itemName}`,
      ...reviews.slice(0, 25).map((r) => `- (${r.rating}/5) ${r.comment.replace(/\s+/g, ' ').slice(0, 300)}`),
    ].join('\n');
    return this.ai
      .ask<{ summary?: string; pros?: string[]; cons?: string[] }>(
        system,
        user,
        AiFeaturesService.reviewDigestSchema,
      )
      .pipe(
        map((raw) => ({
          summary: typeof raw?.summary === 'string' ? raw.summary.trim() : '',
          pros: (Array.isArray(raw?.pros) ? raw.pros : []).map(String).filter(Boolean).slice(0, 3),
          cons: (Array.isArray(raw?.cons) ? raw.cons : []).map(String).filter(Boolean).slice(0, 3),
        })),
      );
  }

  // ===== تعبئة حقول الأدوات بالصوت =====
  /**
   * يحوّل ما قاله المستخدم إلى قيم حقول نموذج: لكل حقل قيمة أو null إن لم يذكره.
   * الكود يتحقق من كل قيمة (رقم، تاريخ، خيار من القائمة) قبل وضعها في الحقل.
   */
  formFill(
    text: string,
    fields: VoiceFieldSpec[],
    today: string = todayLocal(),
  ): Observable<Record<string, string | number | boolean | null>> {
    const properties: Record<string, object> = {};
    for (const [i, f] of fields.entries()) {
      properties[`f${i}`] =
        f.kind === 'number'
          ? { type: ['number', 'null'] }
          : f.kind === 'boolean'
            ? { type: ['boolean', 'null'] }
            : f.options?.length
              ? { type: ['string', 'null'], enum: [...f.options.map((o) => o.value), null] }
              : { type: ['string', 'null'] };
    }
    const schema = { type: 'object', properties, required: Object.keys(properties) };
    const weekday = new Date(`${today}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
    const system = [
      'You fill a web form from what the user said (Arabic or English, possibly spoken and informal).',
      `Today is ${today} (${weekday}). Dates must be YYYY-MM-DD; resolve words like "next Friday" or "بعد أسبوعين" from today.`,
      'For every field return the value the user gave or clearly implied, or null if they did not mention it. Never invent values.',
      'Numbers: digits only, no units (convert words like "مية" or "fifty" to numbers). For a select field return one of the listed values exactly.',
      'A long free-text field (textarea) may receive the user request rewritten clearly in their own language.',
      'Fields (key | type | label | current value | allowed values):',
      ...fields.map(
        (f, i) =>
          `f${i} | ${f.kind} | ${f.label}${f.current ? ` | current: ${f.current}` : ' | empty'}${
            f.options?.length
              ? ` | ${f.options.map((o) => `${o.value}=${o.label}`).join(', ')}`
              : ''
          }`,
      ),
    ].join('\n');
    return this.ai
      .ask<Record<string, unknown>>(system, text, schema)
      .pipe(
        map((raw) => {
          const out = normalizeFormFill(raw, fields);
          // تاريخ نسبي صريح («بعد أسبوع») يُحسب بالكود حين يكون في النموذج حقل تاريخ واحد.
          const dates = fields.flatMap((f, i) => (f.kind === 'date' ? [i] : []));
          const rel = dates.length === 1 ? resolveRelativeDate(text, today) : null;
          if (rel) out[`f${dates[0]}`] = rel;
          return out;
        }),
      );
  }

  // ===== (2) تحليل نية رسالة الحجز =====
  static readonly chatIntentSchema = {
    type: 'object',
    properties: {
      intent: {
        type: 'string',
        enum: ['ExtendDuration', 'ChangeGuests', 'ChangeDate', 'Cancel', 'None'],
      },
      hours: { type: ['number', 'null'] },
      guests: { type: ['number', 'null'] },
      date: { type: ['string', 'null'] },
    },
    required: ['intent', 'hours', 'guests', 'date'],
  };

  /**
   * يستخرج طلب التعديل من رسالة العميل. الناتج يمرّ على normalizeSuggestion،
   * ولا يُرسَل ولا يُطبَّق تلقائياً: يملأ نموذج التعديل ليراجعه العميل. [الدليل: الميزة 2]
   */
  chatIntent(
    message: string,
    booking: Pick<Booking, 'date' | 'startTime' | 'endTime' | 'guests'>,
    today: string = todayLocal(),
  ): Observable<ChangeSuggestion> {
    const system = [
      'You classify a customer message about an existing service booking (venue, catering, photography...).',
      `Booking: date ${booking.date}, from ${booking.startTime} to ${booking.endTime}, ${booking.guests} guests. Today is ${today}.`,
      'intent:',
      '- ExtendDuration: they want MORE hours. hours = extra hours to add (0.5 steps, max 12).',
      '- ChangeGuests: they want a different number of guests. guests = the NEW total number.',
      '- ChangeDate: they want another day. date = the new date as YYYY-MM-DD (resolve words like "next Friday" from today).',
      '- Cancel: they want to cancel the booking.',
      '- None: anything else (questions, thanks, details).',
      'Set every field that does not apply to null.',
      'The message may be in Arabic or English.',
    ].join('\n');
    const text = resolveWeekdays(normalizeArabicMonths(message), today);
    return this.ai.ask<RawChatIntent>(system, text, AiFeaturesService.chatIntentSchema).pipe(
      map((raw) =>
        normalizeSuggestion(
          {
            intent: raw.intent,
            params: {
              ...(raw.hours != null ? { hours: Number(raw.hours) } : {}),
              ...(raw.guests != null ? { guests: Number(raw.guests) } : {}),
              ...(raw.date ? { date: String(raw.date) } : {}),
            },
          },
          today,
        ),
      ),
    );
  }

  // ===== (5) مساعد البائع =====
  static readonly sellerSchema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      description: { type: 'string' },
      keywords: { type: 'array', items: { type: 'string' } },
      categoryId: { type: ['string', 'null'] },
      specifications: {
        type: 'array',
        items: {
          type: 'object',
          properties: { key: { type: 'string' }, value: { type: 'string' } },
          required: ['key', 'value'],
        },
      },
    },
    required: ['name', 'description', 'keywords', 'categoryId', 'specifications'],
  };

  /**
   * مسودة وصف وكلمات مفتاحية وتصنيف ومواصفات لمنتج جديد، من اسمه وملاحظات البائع.
   * لا أسعار من النموذج: نطاق السعر يحسبه الكود من منتجات حقيقية (priceHint).
   */
  sellerDraft(
    name: string,
    notes: string,
    categories: Category[],
    imageBase64?: string,
  ): Observable<SellerDraft> {
    const system = [
      'You help a company list an event equipment product (sale and/or rental) on a marketplace.',
      'From the product name and the seller notes, write:',
      imageBase64
        ? 'A product image is attached. Propose a concise name and visible attributes ONLY. Do not guess hidden damage, dimensions, material certification or specifications that cannot be verified. Seller notes take priority.'
        : 'name: keep the supplied product name.',
      '- description: 2-4 clear sentences for customers (use, material, size, suitable events). Do not invent certifications, brands or numbers that are not in the notes. Mention each fact (such as the size) only once.',
      '- keywords: 5-10 short search words in BOTH Arabic and English.',
      '- categoryId: the best id from this list, or null if none fits (id: English / Arabic):',
      categoryList(categories),
      '- specifications: up to 6 key/value pairs taken ONLY from the notes (e.g. Color, Material, Size). Empty list if the notes have none.',
      'Never output prices.',
      this.langInstruction(),
    ].join('\n');
    const user = `Product name: ${name}\nSeller notes: ${notes || '(none)'}`;
    return this.ai
      .ask<Parameters<typeof normalizeSellerDraft>[0]>(
        system,
        user,
        AiFeaturesService.sellerSchema,
        imageBase64 ? [imageBase64] : undefined,
        '',
      )
      .pipe(map((raw) => normalizeSellerDraft(raw, categories, name)));
  }

  // ===== (13) مولّد الجدول الزمني =====
  static readonly scheduleSchema = {
    type: 'object',
    properties: { titles: { type: 'array', items: { type: 'string' } } },
    required: ['titles'],
  };

  /**
   * جدول مقترح ليوم الفعالية. الهيكل (الأوقات والأعداد والمتحدثون) يبنيه الكود في
   * buildScheduleSkeleton فيكون صحيحاً دائماً، والنموذج يكتب عناوين الجلسات فقط.
   * لا يُحفظ تلقائياً: يعرضه المكوّن للمراجعة أولاً.
   */
  scheduleDraft(
    req: ScheduleRequest,
    event: { name: string; type: string; attendees: number },
  ): Observable<EventScheduleItem[]> {
    const lang = this.language.lang();
    const slots = buildScheduleSkeleton(req);
    if (!slots.length) return throwError(() => new AiError('badResponse'));
    const sessions = slots.filter((s) => s.kind === 'session');
    const system = [
      'You name the sessions of an event programme.',
      `Write exactly ${sessions.length} short session titles, in order, one per session below.`,
      'Titles must be generic and fit the event type (a few words each). Do not invent company names, statistics, or claims.',
      'If a session has a speaker, the title may fit that speaker, but never write the speaker name inside the title.',
      this.langInstruction(),
    ].join('\n');
    const user = [
      `Event: ${event.name}`,
      `Type: ${event.type}`,
      `Expected attendees: ${event.attendees}`,
      'Sessions:',
      ...sessions.map(
        (s) => `${s.n}. ${s.start}-${s.end}${s.speaker ? ` (speaker: ${s.speaker})` : ''}`,
      ),
    ].join('\n');
    return this.ai
      .ask<{ titles?: string[] }>(system, user, AiFeaturesService.scheduleSchema, undefined, '')
      .pipe(map((raw) => composeSchedule(slots, raw?.titles, lang)));
  }

  // ===== (14) دعم العملاء =====
  static readonly routeSchema = {
    type: 'object',
    properties: { mode: { type: 'string', enum: ['shop', 'support'] } },
    required: ['mode'],
  };

  /** shop: يبحث عن منتجات أو معدات. support: يسأل عن طلب أو سياسة أو طريقة استخدام المنصة. */
  assistantMode(message: string): Observable<'shop' | 'support'> {
    const system = [
      'Classify a message sent to the assistant of an event equipment marketplace.',
      '"shop": the user is looking for products, equipment, services, venues or catering to buy, rent or book (what they need, quantity, budget).',
      '"support": the user asks about an existing order, rental or booking, its status, payment, delivery, cancellation, refund, deposit, late return, reviews, or how the platform works.',
      'The message may be Arabic or English. Answer with the mode only.',
    ].join('\n');
    return this.ai
      .ask<{ mode?: string }>(system, message, AiFeaturesService.routeSchema)
      .pipe(map((raw) => (raw?.mode === 'support' ? 'support' : 'shop')));
  }

  static readonly chatRouteSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['shop', 'support', 'chat'] },
      reply: { type: 'string' },
    },
    required: ['mode', 'reply'],
  };

  /**
   * مثل assistantMode مع «chat»: تحية أو مجاملة أو سؤال عام عن المساعد نفسه.
   * reply يُستعمل فقط في chat: جملة أو جملتان ودّيتان تعيدان الحديث إلى الفعاليات.
   */
  assistantRoute(
    message: string,
  ): Observable<{ mode: 'shop' | 'support' | 'chat'; reply: string }> {
    const system = [
      'Classify a message sent to the assistant of an event equipment, services and venues marketplace.',
      '"shop": the user is looking for products, equipment, services, venues or catering to buy, rent or book, or wants help preparing an event or party.',
      '"support": the user asks about an existing order, rental or booking, its status, payment, delivery, cancellation, refund, deposit, late return, reviews, or how the platform works.',
      '"chat": greetings, thanks, small talk, jokes, or general questions about you (who are you, what can you do).',
      'reply: ONLY for "chat": one or two warm short sentences answering the user, then offer help with their event. Reply in the same language and dialect the user wrote in. For other modes reply = "".',
    ].join('\n');
    return this.ai
      .ask<{ mode?: string; reply?: string }>(system, message, AiFeaturesService.chatRouteSchema)
      .pipe(
        map((raw) => ({
          mode:
            raw?.mode === 'support' || raw?.mode === 'chat'
              ? raw.mode
              : ('shop' as 'shop' | 'support' | 'chat'),
          reply: typeof raw?.reply === 'string' ? raw.reply.trim() : '',
        })),
      );
  }

  static readonly supportSchema = {
    type: 'object',
    properties: {
      topics: { type: 'array', items: { type: 'string', enum: SUPPORT_TOPICS } },
    },
    required: ['topics'],
  };

  /**
   * يصنّف سؤال الدعم إلى مواضع معروفة (حتى اثنين). النموذج لا يكتب الجواب،
   * فالنص ثابت ومبني على ثوابت النظام (ai-support.utils). other = خارج المنصة أو غير مغطّى.
   */
  supportTopics(message: string): Observable<SupportTopic[]> {
    const forced = forcedSupportTopics(message);
    if (forced) return of(forced);
    const system = [
      'You classify a customer support question for an event equipment and services marketplace.',
      'Choose 1 or 2 topics that best match the question, from this list (topic: meaning):',
      ...SUPPORT_TOPICS.map((t) => `- ${t}: ${TOPIC_HINTS[t]}`),
      'Use "other" ONLY if the question is not about this platform, or none of the topics fits.',
      'The question may be in Arabic or English. Output the topic names only.',
    ].join('\n');
    return this.ai
      .ask<{ topics?: string[] }>(system, message, AiFeaturesService.supportSchema)
      .pipe(map((raw) => normalizeTopics(raw?.topics)));
  }

  // ===== (4) مقارنة العروض =====
  static readonly compareSchema = {
    type: 'object',
    properties: {
      mode: { type: 'string', enum: ['buy', 'rent'] },
      quantity: { type: 'integer' },
      days: { type: 'integer' },
      focus: { type: 'string', enum: COMPARE_FOCUSES },
    },
    required: ['mode', 'quantity', 'days', 'focus'],
  };

  /**
   * يفهم معيار العميل بجملة حرة (شراء أم إيجار، الكمية، عدد الأيام، ما يهمه).
   * النموذج لا يرتّب ولا يكتب الأسباب: الترتيب من الكود (ai-compare.utils).
   */
  compareCriteria(text: string, current: CompareCriteria): Observable<CompareCriteria> {
    const system = [
      'Extract the buyer criteria for comparing equipment offers from a short message (Arabic or English).',
      'mode: "rent" if the user wants to rent/hire, otherwise "buy".',
      'quantity: number of units needed (1 if not stated). days: rental length in days (1 if not stated or buying).',
      'focus: what matters most. "price" = cheapest/budget; "rating" = best quality/reviews; "availability" = enough stock/fast/large quantity; "deposit" = low deposit; "balanced" = nothing specific.',
    ].join('\n');
    return this.ai
      .ask<Partial<CompareCriteria>>(system, text, AiFeaturesService.compareSchema)
      .pipe(map((raw) => normalizeCriteria(raw, current)));
  }

  // ===== (8) مساعد التوفّر =====
  static readonly availabilitySchema = {
    type: 'object',
    properties: {
      keywords: { type: 'array', items: { type: 'string' } },
      categoryIds: { type: 'array', items: { type: 'string' } },
      mode: { type: 'string', enum: ['buy', 'rent'] },
      quantity: { type: 'integer' },
      start: { type: 'string' },
      end: { type: 'string' },
    },
    required: ['keywords', 'categoryIds', 'mode', 'quantity', 'start', 'end'],
  };

  /**
   * يفهم طلب التوفّر: ماذا (كلمات وتصنيفات)، كم، شراء أم إيجار، ومن/إلى أي تاريخ.
   * التوفّر الفعلي والتقسيم والبدائل يحسبها الكود بعد ذلك (ai-availability.utils).
   */
  availabilityRequest(
    text: string,
    categories: Category[],
    today: string,
  ): Observable<AvailabilityRequest> {
    const weekday = new Date(`${today}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
    const system = [
      'Extract an availability request for an event equipment marketplace from a message (Arabic or English).',
      `Today is ${today} (${weekday}). Dates must be ISO YYYY-MM-DD. Use an empty string when the user gave no date. Never use today as a default date.`,
      'keywords: 1-3 short product words in English and Arabic, no numbers (e.g. "chair", "كرسي").',
      'categoryIds: ids from this list that fit, else [].',
      categoryList(categories),
      'mode: "rent" only if the user says rent/hire (أجر، إيجار), otherwise "buy".',
      'quantity: number of units (1 if not stated). start/end: rental dates; end equals start for one day.',
    ].join('\n');
    return this.ai
      .ask<Record<string, unknown>>(system, text, AiFeaturesService.availabilitySchema)
      .pipe(
        map((raw) =>
          resolveAvailabilityRelativeDate(
            normalizeAvailabilityRequest(raw, categories, today),
            text,
            today,
          ),
        ),
      );
  }
}

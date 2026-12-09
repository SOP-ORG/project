import { inject, Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { Booking, Category, EventScheduleItem } from '../models';
import { todayLocal } from '../utils/date.utils';
import {
  buildScheduleSkeleton,
  composeSchedule,
  ScheduleRequest,
} from '../utils/ai-schedule.utils';
import { AvailabilityRequest, normalizeAvailabilityRequest } from '../utils/ai-availability.utils';
import { COMPARE_FOCUSES, CompareCriteria, normalizeCriteria } from '../utils/ai-compare.utils';
import {
  normalizeTopics,
  SUPPORT_TOPICS,
  SupportConstants,
  SupportTopic,
  TOPIC_HINTS,
} from '../utils/ai-support.utils';
import { ACCEPT_HOURS } from '../utils/delivery.utils';
import { normalizeSellerDraft, SellerDraft } from '../utils/ai-seller.utils';
import { normalizeIntent, ShoppingIntent } from '../utils/ai-shopping.utils';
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
    return this.language.lang() === 'ar'
      ? 'Write every user-facing text (reply, explanations, titles) in Arabic.'
      : 'Write every user-facing text (reply, explanations, titles) in English.';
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

  shoppingIntent(message: string, categories: Category[]): Observable<ShoppingIntent> {
    const system = [
      'You are a shopping assistant for an event equipment, services, venues and catering marketplace (sale, rental and booking).',
      'Extract search criteria from the user message. Do NOT invent products or prices.',
      'Choose categoryIds ONLY from this list (id: English / Arabic):',
      categoryList(categories),
      'keywords: short search words in BOTH English and Arabic when possible.',
      'maxPrice: a number in JOD only if the user gave a budget per item, else null.',
      'offer: "rent" if they want to rent, "sale" if they want to buy, otherwise "any".',
      'quantity: how many items they need, or null.',
      'reply: one short friendly sentence in your own words saying what you will search for (do not repeat the user message).',
      'Example: "I need 100 gold chairs to rent under 5 JOD a day" ->',
      '{"categoryIds":[<id of Chairs>],"keywords":["chair","gold","كرسي","ذهبي"],"maxPrice":5,"offer":"rent","quantity":100,"reply":"..."}',
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<ShoppingIntent>>(system, message, AiFeaturesService.shoppingSchema)
      .pipe(map((raw) => normalizeIntent(raw, categories)));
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
    return this.ai.ask<RawChatIntent>(system, message, AiFeaturesService.chatIntentSchema).pipe(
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
      '- description: 2-4 clear sentences for customers (use, material, size, suitable events). Do not invent certifications, brands or numbers that are not in the notes.',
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
      .ask<{ titles?: string[] }>(system, user, AiFeaturesService.scheduleSchema)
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
      .pipe(map((raw) => normalizeAvailabilityRequest(raw, categories, today)));
  }
}

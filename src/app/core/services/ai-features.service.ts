import { inject, Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { Booking, Category, EventScheduleItem } from '../models';
import { todayLocal } from '../utils/date.utils';
import {
  buildScheduleSkeleton,
  composeSchedule,
  ScheduleRequest,
} from '../utils/ai-schedule.utils';
import { normalizeSellerDraft, SellerDraft } from '../utils/ai-seller.utils';
import { normalizeIntent, ShoppingIntent } from '../utils/ai-shopping.utils';
import { AiError, AiService } from './ai.service';
import { normalizeSuggestion } from './booking-change.service';
import { ChangeSuggestion } from './chat.service';
import { LanguageService } from './language.service';

interface RawChatIntent {
  intent: ChangeSuggestion['intent'];
  hours: number | null;
  guests: number | null;
  date: string | null;
}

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
      'You are a shopping assistant for an event equipment marketplace (sale and rental).',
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
    required: ['description', 'keywords', 'categoryId', 'specifications'],
  };

  /**
   * مسودة وصف وكلمات مفتاحية وتصنيف ومواصفات لمنتج جديد، من اسمه وملاحظات البائع.
   * لا أسعار من النموذج: نطاق السعر يحسبه الكود من منتجات حقيقية (priceHint).
   */
  sellerDraft(name: string, notes: string, categories: Category[]): Observable<SellerDraft> {
    const system = [
      'You help a company list an event equipment product (sale and/or rental) on a marketplace.',
      'From the product name and the seller notes, write:',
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
      .ask<Parameters<typeof normalizeSellerDraft>[0]>(system, user, AiFeaturesService.sellerSchema)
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
}

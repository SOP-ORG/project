import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { Booking, Category } from '../models';
import { todayLocal } from '../utils/date.utils';
import { BudgetLineRaw, normalizeBudgetLines } from '../utils/ai-budget.utils';
import { normalizeRoomPlan, RoomPlan } from '../utils/ai-room.utils';
import { ContractLine } from '../utils/ai-tools.utils';
import { normalizeSellerDraft, SellerDraft } from '../utils/ai-seller.utils';
import { normalizeIntent, ShoppingIntent } from '../utils/ai-shopping.utils';
import { AiService } from './ai.service';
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
  roomPlan(imageBase64: string, eventType: string, guests: number | null): Observable<RoomPlan> {
    const system = [
      'You are an event planner looking at a photo of an empty venue.',
      'Briefly describe the space (size, shape, light, obstacles) in summary (1-2 sentences).',
      'Then suggest up to 8 placements of event equipment that fit THIS space.',
      'For each: item (short name), keywords (2-4 search words in English and Arabic, e.g. "stage", "منصة"),',
      'quantity (whole number), x and y = where it goes in the photo as fractions from 0 to 1',
      '(x: 0 = left edge, 1 = right edge; y: 0 = top, 1 = bottom), and reason (one short sentence).',
      'Only place items on the floor area you can see. Do not output prices.',
      this.langInstruction(),
    ].join('\n');
    const user = `Event type: ${eventType || 'general event'}. Guests: ${guests ?? 'unknown'}.`;
    return this.ai
      .ask<Parameters<typeof normalizeRoomPlan>[0]>(system, user, AiFeaturesService.roomSchema, [
        imageBase64,
      ])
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
    const system = [
      'You plan the equipment budget of an event on a marketplace for event equipment (rent or buy).',
      'Return 4 to 8 budget lines for the main equipment this event needs.',
      'For each line: item (short name), keywords (2-4 search words in English and Arabic),',
      'weight = relative importance of its cost (e.g. venue setup 5, chairs 3, decoration 2); NOT money,',
      'quantity = how many units for the given number of guests, rent = true unless people usually buy it,',
      'note = one short tip to save money on this line.',
      'Prefer items from these categories (English / Arabic):',
      categories.map((c) => `${c.nameEn} / ${c.nameAr}`).join('\n'),
      'advice: 1-2 sentences of general advice for this budget. Never output prices or currency amounts.',
      this.langInstruction(),
    ].join('\n');
    const user = `Event type: ${eventType || 'general event'}. Guests: ${guests}. Notes: ${notes || '(none)'}`;
    return this.ai
      .ask<{ advice?: unknown; lines?: unknown[] }>(system, user, AiFeaturesService.budgetSchema)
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
      lines: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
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
    required: ['theme', 'colors', 'layout', 'tips', 'lines'],
  };

  /** فكرة الفعالية وتوزيعها وقائمة احتياجاتها. المنتجات الحقيقية يختارها الكود لكل بند. */
  eventDesign(
    description: string,
    guests: number,
    categories: Category[],
  ): Observable<EventDesign> {
    const system = [
      'You are an event designer for a marketplace of event equipment and services.',
      'From the description, propose: theme (one line), colors (3-5 color names),',
      'layout (2-3 sentences on how to arrange the space for the number of guests),',
      'tips (3 short practical tips), and lines = 4-8 pieces of equipment the event needs.',
      'For each line: item, keywords (3-5 search words: the item type in English FIRST, then in Arabic, e.g. ["chair", "كرسي"]),',
      'weight (relative importance, not money),',
      'quantity for the number of guests, rent (true unless people usually buy it), note (one short sentence).',
      'Prefer items from these categories (English / Arabic):',
      categories.map((c) => `${c.nameEn} / ${c.nameAr}`).join('\n'),
      'Never output prices.',
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<{
        theme?: unknown;
        colors?: unknown[];
        layout?: unknown;
        tips?: unknown[];
        lines?: unknown[];
      }>(system, `Guests: ${guests}. Description: ${description}`, AiFeaturesService.designerSchema)
      .pipe(
        map((raw) => ({
          theme: String(raw.theme ?? '').trim(),
          colors: (raw.colors ?? []).map(String).filter(Boolean).slice(0, 6),
          layout: String(raw.layout ?? '').trim(),
          tips: (raw.tips ?? []).map(String).filter(Boolean).slice(0, 5),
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
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<ShoppingIntent>>(
        system,
        'What is this item? Return the search criteria.',
        AiFeaturesService.shoppingSchema,
        [imageBase64],
      )
      .pipe(map((raw) => normalizeIntent(raw, categories)));
  }

  // ===== (3) شراء أم تأجير؟ =====
  static readonly adviceSchema = {
    type: 'object',
    properties: { advice: { type: 'string' } },
    required: ['advice'],
  };

  /** شرح قصير لنتيجة محسوبة سلفاً. الأرقام من الكود، والنموذج لا يغيّرها. */
  rentOrBuyAdvice(productName: string, facts: string): Observable<string> {
    const system = [
      'You advise an event organizer whether to rent or buy equipment.',
      'The numbers below were computed exactly. Do NOT change or recompute them.',
      'Write 2-3 short sentences: which option is better and why, and one non-price factor',
      '(storage, maintenance, transport, resale, how often styles change).',
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<{ advice?: unknown }>(
        system,
        `Item: ${productName}\n${facts}`,
        AiFeaturesService.adviceSchema,
      )
      .pipe(map((raw) => String(raw.advice ?? '').trim()));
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
          properties: { description: { type: 'string' }, amount: { type: ['number', 'null'] } },
          required: ['description', 'amount'],
        },
      },
      statedTotal: { type: ['number', 'null'] },
      hiddenCosts: { type: 'array', items: { type: 'string' } },
      risks: { type: 'array', items: { type: 'string' } },
      cancellation: { type: 'string' },
      missing: { type: 'array', items: { type: 'string' } },
    },
    required: [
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
    const system = [
      'You review a contract or price quote for event services or equipment on behalf of the customer.',
      'Extract ONLY what is written in the text. Never invent amounts.',
      'summary: 2 sentences. lines: each priced item with amount as a number exactly as written (null if not stated).',
      'statedTotal: the total written in the text, or null.',
      'hiddenCosts: fees or conditions that may add cost (delivery, overtime, damage, taxes, deposits).',
      'risks: unclear or unfair terms for the customer. cancellation: the cancellation/refund terms, or "not stated".',
      'missing: important things a good contract should state but this one does not (dates, times, quantities, deposit refund, liability).',
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<ContractAnalysis> & { lines?: unknown[] }>(
        system,
        text.slice(0, 8000),
        AiFeaturesService.contractSchema,
      )
      .pipe(
        map((raw) => ({
          summary: String(raw.summary ?? '').trim(),
          lines: (raw.lines ?? [])
            .map((l) => l as { description?: unknown; amount?: unknown })
            .filter((l) => String(l?.description ?? '').trim())
            .slice(0, 30)
            .map((l) => ({
              description: String(l.description).trim(),
              amount: typeof l.amount === 'number' && Number.isFinite(l.amount) ? l.amount : null,
            })),
          statedTotal:
            typeof raw.statedTotal === 'number' && Number.isFinite(raw.statedTotal)
              ? raw.statedTotal
              : null,
          hiddenCosts: (raw.hiddenCosts ?? []).map(String).filter(Boolean).slice(0, 10),
          risks: (raw.risks ?? []).map(String).filter(Boolean).slice(0, 10),
          cancellation: String(raw.cancellation ?? '').trim(),
          missing: (raw.missing ?? []).map(String).filter(Boolean).slice(0, 10),
        })),
      );
  }

  // ===== (8) محلل الفعالية =====
  static readonly analyzerSchema = {
    type: 'object',
    properties: {
      feasibility: { type: 'string', enum: ['good', 'risky', 'critical'] },
      summary: { type: 'string' },
      risks: { type: 'array', items: { type: 'string' } },
      suggestions: { type: 'array', items: { type: 'string' } },
      sustainability: { type: 'array', items: { type: 'string' } },
    },
    required: ['feasibility', 'summary', 'risks', 'suggestions', 'sustainability'],
  };

  /** الجدوى والمخاطر والاستدامة، مبنية على أرقام يحسبها الكود (eventMetrics + الميزانية). */
  eventAnalysis(facts: string): Observable<EventAnalysis> {
    const system = [
      'You analyze an event plan for an organizer. The facts below were computed exactly; rely on them.',
      'feasibility: "good", "risky" or "critical" (time left, budget per guest, unfinished tasks, unmet requirements).',
      'summary: 2 sentences. risks: 3-5 concrete risks. suggestions: 3-5 concrete next steps.',
      'sustainability: 2-4 ideas to reduce waste (rent instead of buy, reusable decor, local suppliers...).',
      'Do not invent prices.',
      this.langInstruction(),
    ].join('\n');
    return this.ai
      .ask<Partial<EventAnalysis>>(system, facts, AiFeaturesService.analyzerSchema)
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
        })),
      );
  }
}

export interface EventDesign {
  theme: string;
  colors: string[];
  layout: string;
  tips: string[];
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
}

export interface EventAnalysis {
  feasibility: 'good' | 'risky' | 'critical';
  summary: string;
  risks: string[];
  suggestions: string[];
  sustainability: string[];
}

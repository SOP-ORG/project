import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';
import { AiService } from './ai.service';
import { LanguageService } from './language.service';
import {
  budgetFromNotes,
  normalizePackageDraft,
  PackageCandidate,
} from '../utils/ai-package.utils';
import { normalizeCondition } from '../utils/ai-condition.utils';
import { PricingAdvice } from '../utils/ai-pricing.utils';

@Injectable({ providedIn: 'root' })
export class AiOwnerService {
  private readonly ai = inject(AiService);
  private readonly language = inject(LanguageService);
  private get lang(): string {
    return this.language.lang() === 'ar'
      ? 'OUTPUT LANGUAGE: Arabic. Write user-facing text in Arabic.'
      : 'OUTPUT LANGUAGE: English. Write user-facing text in English.';
  }

  pricingReasons(facts: PricingAdvice) {
    const allowed = [
      // بلا عروض مقارنة لا يُقال إن التقدير مبني على أسعار السوق.
      ...(facts.sampleCount ? ['market'] : []),
      ...(facts.trend !== null ? ['demand'] : []),
      ...(facts.seasonal !== null ? ['seasonality'] : []),
      ...(facts.occupancy !== null ? ['availability'] : []),
      ...(facts.averageRentalDays !== null ? ['duration'] : []),
      ...(facts.trend === null || facts.seasonal === null ? ['limitedData'] : []),
    ];
    const schema = {
      type: 'object',
      properties: { reasons: { type: 'array', items: { type: 'string', enum: allowed } } },
      required: ['reasons'],
    };
    return this.ai
      .ask<{ reasons?: unknown }>(
        'Select up to three most relevant explanation topics from the allowed enum for these already computed pricing facts. Do not output numbers or change the price.',
        JSON.stringify(facts),
        schema,
        undefined,
        '',
      )
      .pipe(
        map((raw) =>
          [
            ...new Set(
              (Array.isArray(raw?.reasons) ? raw.reasons : []).filter(
                (x): x is string => typeof x === 'string' && allowed.includes(x),
              ),
            ),
          ].slice(0, 3),
        ),
      );
  }

  conditionDraft(imageBase64: string) {
    const schema = {
      type: 'object',
      properties: {
        condition: { type: 'string', enum: ['Excellent', 'Good', 'Fair', 'Unknown'] },
        confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
        summary: { type: 'string' },
        defects: { type: 'array', items: { type: 'string' } },
      },
      required: ['condition', 'confidence', 'summary', 'defects'],
    };
    const system = [
      'Inspect ONLY visible wear in this original equipment photograph.',
      'Return Unknown and low confidence if the image is unclear or not equipment. Excellent means no wear is visible, not proof of no damage.',
      'List only clearly visible scratches, dents or wear. Do not infer internal faults, safety, age, newness, cause, responsibility or monetary deductions.',
      'The owner must inspect the real item and compare original handover photos before deciding anything.',
      this.lang,
    ].join('\n');
    return this.ai
      .ask<unknown>(
        system,
        this.language.lang() === 'ar'
          ? 'حلّل الحالة الظاهرة فقط، واكتب الملخص والعيوب باللغة العربية.'
          : 'Inspect the visible equipment condition. Write the summary and defects in English.',
        schema,
        [imageBase64],
        '',
      )
      .pipe(map(normalizeCondition));
  }

  packageDraft(
    eventType: string,
    attendees: number,
    notes: string,
    candidates: PackageCandidate[],
  ) {
    const schema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: { itemId: { type: 'string' }, quantity: { type: 'integer' } },
            required: ['itemId', 'quantity'],
          },
        },
      },
      required: ['name', 'description', 'items'],
    };
    const system = [
      'Suggest an event package using ONLY the owner catalogue IDs below. Never invent items or prices.',
      'Select at most 10 distinct items. Product quantities must not exceed quantityLimit; a service appears once.',
      'Consider event type and attendees. Output no monetary values. Explain scope without guaranteeing availability.',
      'Include only items relevant to what the notes ask for; fewer items are better than unrelated ones.',
      'If the notes state a budget, keep the sum of unitPrice × quantity within it.',
      this.lang,
    ].join('\n');
    return this.ai
      .ask<unknown>(
        system,
        JSON.stringify({ eventType, attendees, notes, catalogue: candidates.slice(0, 100) }),
        schema,
        undefined,
        '',
      )
      .pipe(map((raw) => normalizePackageDraft(raw, candidates, budgetFromNotes(notes))));
  }
}

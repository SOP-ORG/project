import { Product } from '../models';
export interface ConditionDraft {
  condition: Product['condition'] | null;
  confidence: 'low' | 'medium' | 'high';
  summary: string;
  defects: string[];
}
/** الصورة لا تثبت أن المنتج جديد، ولا تحدد مسؤولية التلف أو قيمة خصم التأمين. */
export function normalizeCondition(raw: unknown): ConditionDraft {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    condition: ['Excellent', 'Good', 'Fair'].includes(String(r['condition']))
      ? (r['condition'] as Product['condition'])
      : null,
    confidence:
      r['confidence'] === 'high' || r['confidence'] === 'medium' ? r['confidence'] : 'low',
    summary: String(r['summary'] ?? '')
      .trim()
      .slice(0, 1200),
    defects: (Array.isArray(r['defects']) ? r['defects'] : [])
      .filter((v): v is string => typeof v === 'string')
      .map((s) => s.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 8),
  };
}

import { describe, expect, it } from 'vitest';
import ar from '../../../public/i18n/ar.json';
import en from '../../../public/i18n/en.json';

/** كل مفاتيح الكائن بصيغة مسطّحة (a.b.c)، لمقارنة ملفي الترجمة. */
function flatKeys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    flatKeys(v, prefix ? `${prefix}.${k}` : k),
  );
}

describe('i18n parity', () => {
  it('ar.json and en.json have identical key sets', () => {
    const arKeys = new Set(flatKeys(ar));
    const enKeys = new Set(flatKeys(en));
    const missingInEn = [...arKeys].filter((k) => !enKeys.has(k));
    const missingInAr = [...enKeys].filter((k) => !arKeys.has(k));
    expect({ missingInEn, missingInAr }).toEqual({ missingInEn: [], missingInAr: [] });
  });
});

import { describe, it, expect } from 'vitest';
import { normalizeCondition } from './ai-condition.utils';
describe('condition assessment', () => {
  it('does not infer newness or financial damage grades', () => {
    expect(
      normalizeCondition({
        condition: 'New',
        damagePercent: 100,
        confidence: 'certain',
        defects: ['Scratch', null],
      }),
    ).toEqual({ condition: null, confidence: 'low', summary: '', defects: ['Scratch'] });
  });
  it('accepts a visible condition and safely handles malformed model fields', () => {
    expect(
      normalizeCondition({ condition: 'Good', confidence: 'medium', defects: 'bad' }).condition,
    ).toBe('Good');
    expect(normalizeCondition(null).defects).toEqual([]);
  });
});

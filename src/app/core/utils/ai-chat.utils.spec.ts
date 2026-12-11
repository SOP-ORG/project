import { buildQuickActions, detectSmallTalk, quickActionIds } from './ai-chat.utils';
import { normalizeNeeds } from './ai-shopping.utils';
import { coerceFieldValue, normalizeFormFill, VoiceFieldSpec } from './voice-fill.utils';

describe('detectSmallTalk', () => {
  it('recognises Arabic and English greetings', () => {
    expect(detectSmallTalk('مرحبا')).toBe('greeting');
    expect(detectSmallTalk('أهلين!')).toBe('greeting');
    expect(detectSmallTalk('السلام عليكم')).toBe('greeting');
    expect(detectSmallTalk('Hello')).toBe('greeting');
    expect(detectSmallTalk('hey!!')).toBe('greeting');
  });

  it('prefers "how are you" and thanks over a plain greeting', () => {
    expect(detectSmallTalk('مرحبا، كيفك؟')).toBe('howAreYou');
    expect(detectSmallTalk('hi, how are you?')).toBe('howAreYou');
    expect(detectSmallTalk('شكرا')).toBe('thanks');
    expect(detectSmallTalk('bye')).toBe('bye');
  });

  it('does not treat real requests as small talk', () => {
    expect(detectSmallTalk('مرحبا بدي 100 كرسي')).toBeNull();
    expect(detectSmallTalk('hello I need chairs for a wedding')).toBeNull();
    expect(detectSmallTalk('')).toBeNull();
  });

  it('builds quick actions; AI tools only for customers and none on goodbye', () => {
    expect(quickActionIds('greeting', false)).not.toContain('tools');
    expect(quickActionIds('greeting', true)).toContain('tools');
    expect(quickActionIds('bye', true)).toEqual([]);
    const [party, , , , tools] = buildQuickActions(quickActionIds('welcome', true));
    expect(party.link).toBeUndefined();
    expect(tools.link).toBe('/ai');
  });
});

describe('normalizeNeeds', () => {
  it('keeps word lists from {en, ar} objects without numbers or duplicates', () => {
    expect(
      normalizeNeeds([
        { en: 'Chair', ar: 'كرسي' },
        { en: 'table', ar: 'table' },
        { en: '50', ar: '' },
      ]),
    ).toEqual([['chair', 'كرسي'], ['table']]);
    expect(normalizeNeeds('bad')).toEqual([]);
    expect(normalizeNeeds(undefined)).toEqual([]);
  });
});

describe('voice form fill', () => {
  const fields: VoiceFieldSpec[] = [
    { kind: 'number', label: 'Guests', min: 1, max: 500 },
    { kind: 'date', label: 'Date' },
    {
      kind: 'select',
      label: 'Type',
      options: [
        { value: 'Wedding', label: 'عرس' },
        { value: 'Party', label: 'حفلة' },
      ],
    },
    { kind: 'text', label: 'Notes', maxLength: 5 },
    { kind: 'time', label: 'Start' },
  ];

  it('validates and clamps each value', () => {
    expect(coerceFieldValue('١٥٠', fields[0])).toBe(150);
    expect(coerceFieldValue(9000, fields[0])).toBe(500);
    expect(coerceFieldValue('2027-02-30x', fields[1])).toBe('2027-02-30');
    expect(coerceFieldValue('tomorrow', fields[1])).toBeUndefined();
    expect(coerceFieldValue('حفلة', fields[2])).toBe('Party');
    expect(coerceFieldValue('Concert', fields[2])).toBeUndefined();
    expect(coerceFieldValue('abcdefgh', fields[3])).toBe('abcde');
    expect(coerceFieldValue('9:30', fields[4])).toBe('09:30');
    expect(coerceFieldValue('25:00', fields[4])).toBeUndefined();
  });

  it('drops nulls and invalid values from the model reply', () => {
    expect(
      normalizeFormFill({ f0: 120, f1: null, f2: 'Wedding', f3: '', f4: 'x' }, fields),
    ).toEqual({ f0: 120, f2: 'Wedding' });
    expect(normalizeFormFill(null, fields)).toEqual({});
  });
});

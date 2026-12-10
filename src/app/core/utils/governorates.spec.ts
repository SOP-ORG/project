import { areaLabel, GOVERNORATES, governoratesOf, toGovernorate } from './governorates';

describe('governorates', () => {
  it('lists the 12 governorates of Jordan', () => {
    expect(GOVERNORATES.length).toBe(12);
  });

  it('maps old free-text names to keys and keeps list order', () => {
    expect(toGovernorate('عمّان')).toBe('amman');
    expect(toGovernorate('إربد')).toBe('irbid');
    expect(toGovernorate(' Aqaba ')).toBe('aqaba');
    expect(toGovernorate('حي نزال')).toBeNull();
    expect(governoratesOf(['العقبة', 'zarqa', 'zarqa', 'غير معروف', 'عمان'])).toEqual([
      'amman',
      'zarqa',
      'aqaba',
    ]);
  });

  it('labels keys with a translation key and old text as is', () => {
    expect(areaLabel('karak')).toBe('governorates.karak');
    expect(areaLabel('وسط البلد')).toBe('وسط البلد');
  });
});

import { describe, expect, it } from 'vitest';
import { preferenceCommand, wantsSecretaryHidden } from './secretary-preferences';

it('recognizes only direct requests to hide the secretary', () => {
  for (const text of ['اختبأ', 'اختبئ', 'اختفي', 'ارجع على مكانك', 'ريفا، ارجعي لمكانك', 'hide']) {
    expect(wantsSecretaryHidden(text)).toBe(true);
  }
  for (const text of ['لا تختفي', 'اخفي التقرير', 'ارجع على الصفحة', 'hide this order']) {
    expect(wantsSecretaryHidden(text)).toBe(false);
  }
});

describe('spoken appearance preferences', () => {
  it('understands explicit Arabic and English language and theme requests', () => {
    expect(preferenceCommand('حول اللغة للإنجليزي')).toEqual({language:'en'});
    expect(preferenceCommand('خلي الموقع عربي')).toEqual({language:'ar'});
    expect(preferenceCommand('فعل الدارك مود')).toEqual({theme:'dark'});
    expect(preferenceCommand('حول للوضع الفاتح')).toEqual({theme:'light'});
    expect(preferenceCommand('turn off dark mode')).toEqual({theme:'light'});
    expect(preferenceCommand('switch to English and enable dark mode')).toEqual({language:'en',theme:'dark'});
    expect(preferenceCommand('غير اللغة')).toEqual({language:'toggle'});
  });
  it('leaves questions and negated requests alone', () => {
    expect(preferenceCommand('اشرح لي الوضع الداكن')).toBeNull();
    expect(preferenceCommand('ما تغير اللغة للانجليزي')).toBeNull();
    expect(preferenceCommand("don't enable dark mode")).toBeNull();
    expect(preferenceCommand('افتح المنتجات')).toBeNull();
    expect(preferenceCommand('نزل تقرير بالانجليزي')).toBeNull();
  });
});

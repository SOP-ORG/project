import { foldText } from '../../../core/utils/text.utils';

export function wantsSecretaryHidden(text: string): boolean {
  const t = foldText(text).replace(/[،,.!؟?]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(?:يا )?(?:ريتيفا|رتيفا|ريفا|retiva|rattiva|riva) /, '')
    .replace(/^(?:لو سمحت[ي]?|ممكن|please) | (?:لو سمحت[ي]?|please)$/g, '');
  return /^(?:اختب[ايئ]ي?|اختفي?|تخب[اي]|ارجعي? (?:علي |ع ?|الي |ل)?مكانك|hide(?: yourself)?|go back to your (?:place|spot)|go away)$/u.test(t);
}

export interface SecretaryPreferences {
  language?: 'ar' | 'en' | 'toggle';
  theme?: 'dark' | 'light' | 'toggle';
}

export function preferenceCommand(text: string): SecretaryPreferences | null {
  const t=foldText(text);
  if (/تقرير|تقارير|report|pdf|download|export|نزل|حمل/.test(t)) return null;
  if (/(?:^|\s)(?:لا|مش|ما|don't|do not|dont)(?:\s|$)/.test(t) || /اشرح|ليش|لماذا|كيف|شو|explain|what is|why|how to/.test(t)) return null;
  const request=/حول|حولي|غير|بدل|خلي|بدي|شغل|فعل|افتح|طفي|اطفي|الغ|switch|change|set|enable|disable|turn|make/.test(t);
  const short=t.split(' ').length<=3;
  if(!request&&!short) return null;
  const result: SecretaryPreferences={};
  const dark=/داكن|غامق|مظلم|دارك|ليلي|dark|night mode/.test(t);
  const light=/فاتح|مضيء|نهاري|لايت|light/.test(t);
  const off=/طفي|اطفي|الغ|disable|turn off/.test(t);
  if(dark&&!light) result.theme=off?'light':'dark';
  else if(light&&!dark) result.theme=off?'dark':'light';
  else if(/غير|بدل|switch|toggle/.test(t)&&/وضع|ثيم|theme|appearance/.test(t)) result.theme='toggle';
  if(/انجليزي|انجليزيه|english/.test(t)) result.language='en';
  else if(/عربي|عربيه|arabic/.test(t)) result.language='ar';
  else if(/حول|غير|بدل|switch|toggle/.test(t)&&/لغه|language/.test(t)) result.language='toggle';
  return result.language||result.theme?result:null;
}

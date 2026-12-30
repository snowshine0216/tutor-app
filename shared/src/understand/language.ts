import type { UnderstandLanguage } from './types';

export const lineLanguage = (text: string, fallback: UnderstandLanguage): UnderstandLanguage => {
  const han = [...text].filter((ch) => /\p{Script=Han}/u.test(ch)).length;
  const latin = [...text].filter((ch) => /[A-Za-z]/.test(ch)).length;
  if (!han && !latin) return fallback;
  return han >= latin ? 'zh' : 'en';
};

export const asksMeaningInChinese = (text: string) => /[\u4e00-\u9fff]/.test(text) && /什么意思|啥意思|什么叫/.test(text);

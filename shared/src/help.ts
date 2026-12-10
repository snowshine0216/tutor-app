// D29: tell a question she asks ("这题什么意思？", "apple 怎么读", "树怎么写") from an answer she gives, so a help
// question is never recorded as a wrong answer. Pure; used by the voice tool record_attempt (which first accepts
// anything that matches the item's answer key or choices).
// A help phrase only counts inside a longer sentence: "为什么" / "不会" / "What" alone are answers (组词, English).
const ZH = /什么意思|啥意思|意思是|讲讲|讲一下|再讲|解释|怎么(读|念|写|拼|做|算|办)|读什么|念什么|为什么|不懂|不会|不知道|是什么/;
const EN = /\b(what|how|why|mean|meaning|explain|pronounce|pronunciation|spell)\b/i;
const PUNCT = /[\s？?。！!，,、“”"'‘’]/g;

const zhHelp = (s: string) => {
  const m = ZH.exec(s);
  return m !== null && m[0].length < s.replace(PUNCT, '').length;
};
const enHelp = (s: string) => EN.test(s) && (s.match(/[a-z']+/gi) ?? []).length >= 2;

export const isHelpQuestion = (text: string): boolean => {
  const s = text.trim();
  return s.length > 0 && (zhHelp(s) || enHelp(s));
};

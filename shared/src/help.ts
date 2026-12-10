// D29: tell a question she asks ("这题什么意思？", "apple 怎么读", "树怎么写") from an answer she gives, so a help
// question is never recorded as a wrong answer. Pure; used by the voice tool record_attempt.
const ZH = /什么意思|啥意思|意思是|讲讲|讲一下|再讲|解释|怎么(读|念|写|拼|做|算|办)|读什么|念什么|为什么|不懂|不会|不知道|是什么|吗[？?。]?$|呢[？?]?$/;
const EN = /\b(what|how|why|mean|meaning|explain|pronounce|pronunciation|spell)\b/i;
const MARK = /[?？]/;

export const isHelpQuestion = (text: string): boolean => {
  const s = text.trim();
  return s.length > 0 && (MARK.test(s) || ZH.test(s) || EN.test(s));
};

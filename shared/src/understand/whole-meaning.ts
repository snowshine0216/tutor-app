const plain = (text: string): string =>
  text.normalize('NFKC').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').toLowerCase().trim();

const compact = (text: string): string =>
  plain(text).replace(/[\s，。！？,.!?;；:："'()（）【】[\]—\-、·]+/g, '');

const LEADING_NO_ZH = /^(?:不要|别|不用|不必|先不要|先别|先不用)/;
const LEADING_NO_EN = /^(?:please\s+)?(?:don'?t|do\s+not|no\s+need\s+to)\b/i;

const ZH_SCOPE = /(?:整(?:个|道)?(?:句|题)|这(?:整)?(?:句|道?题)|题目|全部|整个)/;
const ZH_ASK = /(?:什么意思|啥意思|的意思|[说讲问](?:的是|了|的)?(?:些)?什么|讲给我听|翻译|中文)/;
const NAMES_WORD = /(?:里面?|中的?)\s*[a-z0-9\u4e00-\u9fff-]{1,20}\s*(?:怎么|是)?(?:翻译|什么意思|啥意思|怎么读|怎么写)|[a-z][a-z'\s-]*[”"]?\s*(?:到底)?(?:是?(?:什么|啥)意思|怎么翻译)/i;

const EN_WORDS = (text: string): string =>
  plain(text).replace(/[^a-z0-9'\s]+/g, ' ').replace(/\s+/g, ' ').trim();

const EN_WHOLE = /\b(?:this|the|whole|entire)\s+(?:sentence|question)\b.*\b(?:mean|means|meaning|translate|chinese)\b|\b(?:mean|means|meaning|translate|show|tell)\b.*\b(?:this|the|whole|entire)\s+(?:sentence|question|meaning)\b|\b(?:whole|entire)\s+meaning\b|\bwhat\s+(?:does|is)\s+(?:this|it)(?:\s+all)?\s+(?:mean|saying)\b/i;

const asksWholeMeaningZh = (raw: string): boolean => {
  const text = compact(raw);
  if (!text || LEADING_NO_ZH.test(text) || NAMES_WORD.test(plain(raw))) return false;
  if (/翻成中文|(?:整句|整个|全部)的?意思/.test(text)) return true;
  return ZH_SCOPE.test(text) && ZH_ASK.test(text);
};

const asksWholeMeaningEn = (raw: string): boolean => {
  const text = EN_WORDS(raw);
  return Boolean(text && !LEADING_NO_EN.test(text) && EN_WHOLE.test(text));
};

export const asksWholeMeaning = (text: string): boolean =>
  asksWholeMeaningZh(text) || asksWholeMeaningEn(text);

const DONT_ZH = /(?:不懂|不太懂|没懂|没听懂|没听明白|不明白|不太明白|听不懂|看不懂|没看懂|还是不会)/;
const DONT_EN = /\b(?:don'?t|do\s+not)\s+(?:understand|get\s+it)\b/i;
const DONT_EN_EXTRA = /\b(?:i|still|really|don'?t|do|not|understand|get|it|please|teacher)\b/gi;
const NEGATED_DONT = /不是(?:不|没)/;

export const isDontUnderstand = (raw: string): boolean => {
  const text = compact(raw);
  if (!text || NEGATED_DONT.test(text)) return false;
  const en = EN_WORDS(raw);
  if (DONT_EN.test(en)) return en.replace(DONT_EN_EXTRA, '').replace(/[^a-z]/gi, '').length === 0;
  return DONT_ZH.test(text) && text.length <= 20 && !/[a-z]{2,}/i.test(raw) && !/老师$/.test(text);
};

const bare = (text: string) => text.normalize('NFKC').replace(/[\s。.!?！？,，;；]+$/g, '');

export const containsWholeMeaning = (reply: string, meaning: string): boolean => {
  const target = bare(meaning);
  return Boolean(target) && reply.normalize('NFKC').includes(target);
};

export const ensureWholeMeaning = (reply: string, meaning: string): string => {
  const trimmed = meaning.trim();
  if (!trimmed || containsWholeMeaning(reply, trimmed)) return reply;
  const body = reply.trim();
  return body ? `${trimmed} ${body}` : trimmed;
};

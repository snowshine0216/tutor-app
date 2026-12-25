// T128 part 6: rule-based decision for when a typed follow-up explains the question and needs notes.
// Default is NO notes; only a short list of doing verbs counts as asking for the method.
export type ExplainTurn = {
  question: string;
  assessment: { kind: 'verdict'; verdict: { right: boolean } } | { kind: 'confirm' | 'retry' | 'none' };
  word: string | null;
  pronounce: string | null;
};

// Quoted text and "I have read it" are no part of the request.
const ALREADY_READ = /(?:读|念)(?:完|过|懂)?(?:题目?)?了(?:题目?|[一两三几]遍|好几遍)?|(?<!\b(?:do|can|did|should|could|would)\s)\bi(?:['’]ve|\s+have)?\s+(?:already\s+)?read\s+(?:it|this|that|the\s+question)\b(?!\s+(?:wrong|right))/gi;
const requestOf = (s: string): string => s.replace(/[“"「『][^”"」』]*[”"」』]/g, '').replace(ALREADY_READ, '');

// (b) Method: short list of doing verbs after 怎么/如何/咋, question-write, why, or English how/what-do-I-do.
const HOW_ZH = /(?:怎么|如何|咋)(?:做|算|填|选|连|圈|画|涂|数(?!笔)|比|改|开始(?!读|念)|组词|造句|列|排|解(?!释)|想|分|凑|回答|答|判断|办|弄|得|来的)/;
const QUESTION_WRITE = /(?:(?:这|那)(?:道|一|个)?|第\s*(?:\d+|[一二三四五六七八九十百]+)\s*)题怎么写/;
const WHY = /(?:为什么|为啥)(?!.*(?:读|念|发音))|\bwhy\b/i;
const HOW_EN = /\bhow\s+(?:(?:do|can|should|would)\s+(?:i|you|we)|to)\s+(?:do|solve|choose|pick|answer|fill|find|work\s+out|figure\s+out|count|add|subtract|match|draw|circle|calculate|get|know|finish)\b|\bshow\s+me\s+how(?!\s+to\s+(?:read|say|pronounce|spell|write)\b)\b|\bwhat\s+(?:do|should)\s+i\s+do\b|^\s*how[?.!\s]*$/i;

const isMethod = (s: string): boolean => HOW_ZH.test(s) || QUESTION_WRITE.test(s) || WHY.test(s) || HOW_EN.test(s);

// (c) Exception: trouble filling, choosing or writing the answer (not writing a character itself).
const isAnswerAction = (s: string): boolean =>
  /(?:不会|不知道|不懂)(?:该|要)?(?:填|选)|(?:不会|不知道|不懂)(?:该|要)写|(?:填|选|(?<!上面|题目)写)(?:哪个|什么)(?:字|词|单词)|\bwhich\b.*\b(?:choose|pick|use|fill|put|write)\b/i.test(s);

// (d) Reading, saying, translating, meaning, word/character/pinyin/letter trouble, or what is written.
const READ_OR_MEAN_ZH = /怎么(?:读|念|说|拼|叫|翻译|发音|讲)|(?<!没)读(?!不懂)|念|拼|认(?!真|为)|发音|不会说|翻译|讲的是什么|什么意思|啥意思|意思呀|的意思|写的(?:是)?(?:啥|什么)|写了(?:什么|啥)|上面写什么|听提示|(?:英文|英语)(?!题|作业).*不懂|不懂(?:英文|英语|字)|句.*不懂|单词.*难|解释.*词|说什么|提示是什么|讲一下题目/;
const WORD_TROUBLE_ZH = /(?:字|词|单词|字母)(?:我)?(?:都)?(?:不会|不懂|不认识|不知道|忘了|没懂|不明白)|(?:这个|那个|这几个|那几个|这两个|那两个)(?:字|词|单词|字母)|词语|拼音|声调|生字|不认识/;
const FOREIGN_WORD_ZH = /[A-Za-z]{2,}.*(?:解释|不懂|不会|不认识|不知道|意思|是啥)|(?:解释|不懂|不会|不认识|不知道|意思).*[A-Za-z]{2,}/;
const READ_OR_WORD_EN = /\b(?:read|reading|written|sounds?|pronounce|spell|translate|say|means?|meaning|words?|letters?|characters?)\b|\b(?:what|which)\b.*\bsays\b|\bin\s+(?:chinese|english)\b/i;

const isReadingOrWord = (s: string): boolean =>
  READ_OR_MEAN_ZH.test(s) || WORD_TROUBLE_ZH.test(s) || FOREIGN_WORD_ZH.test(s) || READ_OR_WORD_EN.test(s);

// (e) Hint request, then lost or asks to be taught the question. Everything else: none.
const HINT_ZH_EN = /(?:给|要|来|需)[^，,。？?；;]{0,6}提示|提示一下|再提示|^提示[？?。！!\s]*$|下一步|\b(?:give me|need|want)\s+(?:a\s+)?hint\b|\ba\s+hint\b|\bnext\s+step\b|\bhint\s+please\b|^\s*hint[?.!\s]*$/i;
const LOST_OR_TEACH_ZH = /不(?:太)?(?:懂|明白|理解)|没(?:懂|明白|听懂|看懂|理解)|听不明白|看不明白|读不懂|不明白|不会|不知道|卡住|[做算想]不出|难(?!过)|不太会|答案是什么|(?:填|选)(?:哪|什么|啥|几)|[选是].{1,6}还是|解释|教(?:教|一下)?我|你能教我|再讲一[遍次]|没读懂|错在哪|哪[儿里]错|讲(?:一下)?(?:这|那)道?题|讲(?:讲|一讲)|给我讲一下|帮帮我|帮我一下|能帮我/;
const LOST_OR_TEACH_EN = /\b(?:don['’]?t\s+(?:get|understand|know)|do\s+not\s+(?:understand|know)|tell\s+me\s+how|clue|what\s+is\s+the\s+answer|go\s+wrong|can['’]?t\s+understand|confused|explain|help|not\s+sure|which\s+one|what\s+goes|hard|can['’]?t\s+do|show\s+me|teach\s+me|i(?:['’]m|\s+am)\s+stuck)\b/i;

const isHintOrTeach = (s: string): boolean => HINT_ZH_EN.test(s) || LOST_OR_TEACH_ZH.test(s) || LOST_OR_TEACH_EN.test(s);

/** True only when a model-written follow-up clearly asks to explain the question or its answer. */
export const shouldFetchNotes = ({ question, assessment, word, pronounce }: ExplainTurn): boolean => {
  if (assessment.kind === 'verdict') return !assessment.verdict.right;
  if (assessment.kind === 'confirm' || assessment.kind === 'retry') return false;
  if (word || pronounce) return false;
  const cleaned = requestOf(question);
  if (isMethod(cleaned)) return true;
  if (isAnswerAction(cleaned)) return true;
  if (isReadingOrWord(cleaned)) return false;
  return isHintOrTeach(cleaned);
};

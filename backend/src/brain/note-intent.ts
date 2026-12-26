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


// Everyday wordings with their object: how to mark a tone, tell the time, use a method or check; the first step; which method.
// Checked after the reading rule, because "read the first step" is reading. Tones, clocks and 造句题 sound like reading, so they come first.
const STEP_ZH = /第\s*[一二三四两\d]\s*步(?!.*(?:读|念|意思))|^(?:然后|接下来)呢[？?。！!\s]*$/;
const HOW_OBJECT_ZH = /怎么(?:验算|检查|找规律|看(?:时间|钟|表|几点)|用[^，,。？?]{0,6}法|背(?:乘法|口诀)|变成?(?:复数|大写|小写)|(?:加|减|乘|除)(?!不|了))|法怎么用|(?:空|答案|算式|竖式|得数)(?:应该|该|要)?怎么写/;
const WHICH_METHOD_ZH = /[用有]什么(?:好)?(?:方法|办法)|用(?!中文|英文|英语|汉语|普通话|方言)[^，,。？?]{1,6}还是|什么时候(?:该|要)?用|有什么(?:区别|不同|不一样)/;
const TONE_OR_SENTENCE_ZH = /怎么标|怎么认(?:时间|钟|表)|造句(?:题|题目)?(?:我)?(?:都|还)?(?:不懂|不会)(?!读|念|写|认)/;
const EVERYDAY_EN = /\bwhat\s+(?:do|should|can)\s+i\s+(?:write|put|choose|pick|fill|use|draw|circle)\b|\bhow\s+come\b|\bwhen\s+(?:do|should)\s+(?:i|you|we)\s+use\b|\b(?:first|second|third)\s+step\b|\bthe\s+rule\b|\bhow\s+does\s+(?:it|this|that)\s+work\b/i;
const HOW_OBJECT_EN = /\bhow\s+(?:(?:do|can|should|would)\s+(?:i|you|we)|to)\s+(?:tell\s+(?:the\s+)?time|check|use(?!\s+(?:this|that|the)\s+word)|write\s+(?:the|my)\s+(?:answer|number|sentence))\b/i;

const METHOD = [HOW_ZH, QUESTION_WRITE, WHY, HOW_EN, TONE_OR_SENTENCE_ZH];
const EVERYDAY = [STEP_ZH, HOW_OBJECT_ZH, WHICH_METHOD_ZH, EVERYDAY_EN, HOW_OBJECT_EN];
const isMethod = (s: string): boolean => METHOD.some((rule) => rule.test(s));
const isEveryday = (s: string): boolean => EVERYDAY.some((rule) => rule.test(s));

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

// Same order as N6: method, answer action, then not reading, then everyday, hint or lost.
const asksExplain = (s: string): boolean => {
  if (isMethod(s) || isAnswerAction(s)) return true;
  if (isReadingOrWord(s)) return false;
  return isEveryday(s) || isHintOrTeach(s);
};

export const isMethodQuestion = (text: string): boolean => {
  if (/^[a-z]+[?.!]*$/i.test(text.trim())) return false;
  return asksExplain(requestOf(text));
};

// Spoken lost/teach phrases that are never a 组词 or choice answer. Bare words stay answers.
const saidPhrase = (s: string) => s.replace(/[’‘]/g, "'").replace(/[？?。！!，,.\s]+$/g, '').trim().toLowerCase();
const ZH_START = '(?:(?:喵老师|这道题|这题|这个|老师|我还是|我也|我)[，,\\s]*)*';
const ZH_LOST = '没听懂|没看懂|没明白|没懂|听不明白|看不明白|不太明白|不太懂|不太会|帮帮我|帮我一下|能帮我吗|教教我|教我一下|算不出来|做不出来|想不出来|填哪个|选哪个';
const ZH_HELP = new RegExp(`^${ZH_START}(?:${ZH_LOST})[了啊呀吗呢吧]*$`);
const ZH_OR = /^(?:选|是|填|用).{1,8}还是.{1,8}$/;
const EN_LEAD = "(?:(?:sorry|please|teacher|but)[,.\\s]+)*";
const EN_CORE = "(?:i\\s+(?:still\\s+)?(?:don't|do not)\\s+(?:know|understand|get it)|i(?:'m|\\s+am)\\s+(?:not sure|stuck|lost|confused)|i\\s+(?:can't|cannot)\\s+(?:do it|do this|understand)|(?:(?:can|could)\\s+you\\s+)?(?:please\\s+)?(?:help|teach|show)\\s+me)";
const EN_TAIL = '(?:\\s+(?:this one|this question|about it|the answer|this|it|that|yet|please))?';
const EN_HELP = new RegExp(`^${EN_LEAD}${EN_CORE}${EN_TAIL}$`);
const isLostPhrase = (s: string) => {
  const said = saidPhrase(s);
  return ZH_HELP.test(said) || ZH_OR.test(said) || EN_HELP.test(said);
};

// 说话 record_attempt: method, everyday, hint or a lost/teach phrase. Short 组词 answers such as 为什么 and 提示 stay answers.
export const isRecordHelp = (text: string): boolean => {
  const s = text.trim();
  if (!s || /^[a-z]+[?.!]*$/i.test(s) || /^(?:为什么|为啥|不会|不知道|提示)[？?。！!\s]*$/.test(s)) return false;
  const request = requestOf(s);
  return isLostPhrase(s) || isMethod(request) || isAnswerAction(request) || isEveryday(request) || HINT_ZH_EN.test(request);
};

/** True only when a model-written follow-up clearly asks to explain the question or its answer. */
export const shouldFetchNotes = ({ question, assessment, word, pronounce }: ExplainTurn): boolean => {
  if (assessment.kind === 'verdict') return !assessment.verdict.right;
  if (assessment.kind === 'confirm' || assessment.kind === 'retry') return false;
  if (word || pronounce) return false;
  return asksExplain(requestOf(question));
};

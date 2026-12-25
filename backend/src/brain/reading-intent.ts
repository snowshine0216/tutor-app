const METHOD = /怎么(?:做|解题|解决|算|想|解(?:[？?。]|$))|如何(?:做|解|算)|提示|下一步|how (?:do|can|to).*?(?:solve|do|work out|calculate)|hint|next step/i;
const READING = /什么意思|啥意思|意思呀|的意思|怎么(?:读|念)|读什么|念什么|翻译|讲的是什么|what.*mean|how (?:do you|to) (?:read|pronounce|say)|pronounce|translate|meaning/i;
const CONFUSED = /不(?:太)?懂|没懂|没明白|听不明白|看不明白|没听懂|没看懂|不明白|不会|不知道|don[’']?t get|don['’]?t (?:understand|know|get it)|do not understand|confused|can['’]?t understand/i;
const EXPLAIN = /解释/i;
const WHY = /为什么|\bwhy\b/i;
const NOTE_HOW_OR_WHY = /(?:这|那)(?:道|一)?题怎么写|第\s*\d+\s*题怎么写|怎么(?:做|解题|解决|算|想|填|选|解(?:[？?。]|$))|如何(?:做|解|算|填|选)|提示|下一步|为什么|为啥|\b(?:how\s+(?:do|can|to)\b.*?\b(?:solve|do|work out|calculate)|show me how|why|hint|next step)\b/i;
const NOTE_READ_OR_WORD = /什么意思|啥意思|意思呀|的意思|怎么(?:读|念)|读什么|念什么|不会(?:读|念)|(?:不认识|不知道)(?!.*[选填]).*?(?:字|词)|(?:这|那)个(?:字|词)|读(?:一下|一读|一遍)|念(?:一下|一遍)|翻译|讲的是什么|what.*mean|how\s+(?:do you|to)\s+(?:read|pronounce|say)|pronounce|translate|meaning|\b(?:this|that)\s+(?:word|letter|character)\b/i;
const NOTE_LOST_OR_EXPLAIN = /不(?:太)?(?:懂|明白|理解)|没(?:懂|明白|听懂|看懂|理解)|听不明白|看不明白|不明白|不会|不知道|解释|教教?我|讲(?:讲|一讲|一下|一遍)|\b(?:don['’]?t\s+(?:get|understand|know)|do not understand|can['’]?t understand|confused|explain|help me|i(?:'m| am) stuck)\b/i;

const stripQuotedAndReadHint = (s: string) =>
  s.replace(/[“"「][^”"」]*[”"」]/g, '').replace(/(?:读|念)[^，,。？?；;]{0,8}提示/g, '');

export const asksMethod = (s: string) => METHOD.test(s);

export const needsHelp = (s: string) =>
  asksMethod(s) || READING.test(s) || CONFUSED.test(s) || EXPLAIN.test(s);

export type ExplainTurn = {
  question: string;
  assessment: { kind: 'verdict'; verdict: { right: boolean } } | { kind: 'confirm' | 'retry' | 'none' };
  word: string | null;
  pronounce: string | null;
};

/** True when a model-written follow-up explains the question, so its notes should be fetched. */
export const shouldFetchNotes = ({ question, assessment, word, pronounce }: ExplainTurn): boolean => {
  if (assessment.kind === 'verdict') return !assessment.verdict.right;
  if (assessment.kind === 'confirm' || assessment.kind === 'retry') return false;
  if (word || pronounce) return false;
  if (NOTE_HOW_OR_WHY.test(stripQuotedAndReadHint(question))) return true;
  if (NOTE_READ_OR_WORD.test(question)) return false;
  return NOTE_LOST_OR_EXPLAIN.test(question) || WHY.test(question);
};

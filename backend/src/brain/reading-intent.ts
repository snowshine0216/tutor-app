export const asksMethod = (s: string) =>
  /怎么(?:做|解题|解决|算|想|解(?:[？?。]|$))|如何(?:做|解|算)|提示|下一步|how (?:do|can|to).*?(?:solve|do|work out|calculate)|hint|next step/i.test(s);

export const needsHelp = (s: string) => asksMethod(s) ||
  /什么意思|啥意思|意思呀|的意思|怎么(?:读|念)|读什么|念什么|不(?:太)?懂|没懂|没明白|听不明白|看不明白|没听懂|没看懂|不明白|不会|不知道|翻译|解释|讲的是什么|what.*mean|how (?:do you|to) (?:read|pronounce|say)|pronounce|translate|don[’']?t get|meaning|don['’]?t (?:understand|know|get it)|do not understand|confused|can['’]?t understand/i.test(s);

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
  return asksMethod(question) || needsHelp(question);
};

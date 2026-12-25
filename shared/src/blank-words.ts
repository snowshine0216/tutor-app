// T112: closed vocabularies for reading a reply to a missing-letter blank. Pure.

export const LETTER_NAMES: ReadonlyMap<string, string> = new Map([
  ['ay', 'a'], ['bee', 'b'], ['be', 'b'], ['bea', 'b'], ['cee', 'c'], ['see', 'c'], ['sea', 'c'],
  ['dee', 'd'], ['ee', 'e'], ['ef', 'f'], ['eff', 'f'], ['gee', 'g'], ['aitch', 'h'], ['eye', 'i'],
  ['jay', 'j'], ['kay', 'k'], ['el', 'l'], ['ell', 'l'], ['em', 'm'], ['en', 'n'], ['oh', 'o'],
  ['pea', 'p'], ['pee', 'p'], ['queue', 'q'], ['cue', 'q'], ['are', 'r'], ['ar', 'r'],
  ['es', 's'], ['ess', 's'], ['tea', 't'], ['tee', 't'], ['you', 'u'], ['vee', 'v'],
  ['double-u', 'w'], ['ex', 'x'], ['why', 'y'], ['wy', 'y'], ['zee', 'z'], ['zed', 'z'],
]);

export const letterOf = (word: string): string | undefined =>
  (/^[a-z]$/.test(word) ? word : LETTER_NAMES.get(word));

export const isLetterName = (word: string): boolean =>
  word.length > 1 && LETTER_NAMES.has(word);

// Letter-name spellings that are NOT ordinary homophone words (like sea/tea/bee/are): "em" names M, not the gap "e" in "_m".
export const PURE_LETTER_NAMES: ReadonlySet<string> = new Set([
  'ay', 'cee', 'dee', 'ee', 'ef', 'eff', 'el', 'ell', 'em', 'en', 'es', 'ess',
  'ex', 'gee', 'aitch', 'jay', 'kay', 'oh', 'pee', 'tee', 'vee', 'double-u', 'wy', 'zee', 'zed',
]);

// First-grader homophones (<= 40 groups). Letter-name pairs (sea/see, pee/pea, tee/tea, be/bee) are also checked via LETTER_NAMES.
const HOMOPHONE_GROUPS: readonly (readonly string[])[] = [
  ['son', 'sun'], ['to', 'too', 'two'], ['eye', 'i'], ['no', 'know'], ['for', 'four'],
  ['ate', 'eight'], ['blue', 'blew'], ['red', 'read'], ['meet', 'meat'], ['here', 'hear'],
  ['bear', 'bare'], ['hair', 'hare'], ['right', 'write'], ['by', 'buy', 'bye'], ['our', 'hour'],
  ['week', 'weak'], ['wood', 'would'], ['there', 'their'], ['tail', 'tale'], ['sail', 'sale'],
  ['road', 'rode'], ['nose', 'knows'], ['one', 'won'], ['new', 'knew'], ['be', 'bee'],
  ['pair', 'pear'], ['dear', 'deer'], ['flower', 'flour'], ['made', 'maid'], ['wait', 'weight'],
  ['peace', 'piece'], ['plane', 'plain'], ['mail', 'male'], ['night', 'knight'],
  ['not', 'knot'], ['wear', 'where'],
];

const HOMOPHONE_INDEX: ReadonlyMap<string, ReadonlySet<string>> = HOMOPHONE_GROUPS.reduce((map, group) => {
  const set = new Set(group);
  return group.reduce((m, w) => m.set(w, new Set([...(m.get(w) ?? []), ...set])), map);
}, new Map<string, ReadonlySet<string>>());

/** True when `a` and `b` are different spellings of the same spoken word (letter-name homophones or group list). */
export const areHomophones = (a: string, b: string): boolean => {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  if (!x || !y || x === y) return false;
  const [lx, ly] = [LETTER_NAMES.get(x), LETTER_NAMES.get(y)];
  return Boolean((lx && ly && lx === ly) || HOMOPHONE_INDEX.get(x)?.has(y));
};

export const HESITATION_RE = /^(?:u+m+|u+h+|e+r+m*|h+m+|m+h+m+|m{2,}|a+h+|eh+|huh|呃+|额+)$/i;
export const UH_HUH_RE = /\buh[\s-]+huh\b/i;

export const EN_LEAD_PHRASES: readonly (readonly string[])[] = [
  ['i', 'think', 'it', 'is'], ['i', 'think', "it's"], ['is', 'the', 'answer'], ['the', 'answer', 'is'],
  ['my', 'answer', 'is'], ['the', 'letters', 'are'], ['the', 'letter', 'is'], ['should', 'it', 'be'],
  ['that', 'is', 'right'], ["that's", 'right'], ['that', 'is', 'correct'], ["that's", 'correct'],
  ['the', 'letters'], ['the', 'letter'], ['a', 'letter'], ['it', 'is'], ["it's"], ['it', 'was'],
  ['that', 'is'], ["that's"], ['i', 'mean'], ['i', 'meant'], ['i', 'said'], ['is', 'it'],
  ['i', 'do'], ['i', 'did'], ['i', 'think'], ['thank', 'you'], ['thanks'], ['please'],
  ['letter'], ['letters'], ['teacher'],
];

export const EN_TAIL_PHRASES: readonly (readonly string[])[] = [
  ['is', 'that', 'right'], ['is', 'it', 'right'], ['thank', 'you'], ['thanks'],
  ['please'], ['teacher'], ['right'], ['correct'],
];

export const EN_RIGHT_LEADS: readonly (readonly string[])[] = [
  ['next', 'one'], ['next'], ['skip'], ['下一题'], ['跳过'],
];

export const EN_RIGHT_TAILS: readonly (readonly string[])[] = [
  ...EN_TAIL_PHRASES, ['yes'], ['yeah'], ...EN_RIGHT_LEADS,
];

export const EN_LEAD_NAV: readonly (readonly string[])[] = [
  ['yes'], ['yeah'], ['yea'], ['yep'], ['yup'], ['ya'], ['ok'], ['okay'], ['sure'], ['right'],
];
export const EN_LEAD_NO: readonly (readonly string[])[] = [['no'], ['nope'], ['nah']];
export const EN_ARTICLES: ReadonlySet<string> = new Set(['a', 'an', 'the']);
export const EN_YES_WORDS: ReadonlySet<string> = new Set(['yes', 'yeah', 'yea', 'yep', 'yup', 'ya', 'ok', 'okay', 'sure']);
export const EN_AGREE_WORDS: ReadonlySet<string> = new Set([...EN_YES_WORDS, 'right', 'correct']);
export const EN_NO_WORDS: ReadonlySet<string> = new Set(['no', 'nope', 'nah']);
export const EN_REFUSAL_WORDS: ReadonlySet<string> = new Set([
  'not', 'never', "don't", "doesn't", "didn't", "isn't", "aren't", "can't", "won't",
]);

const ZH_YES_WORDS: readonly string[] = [
  '是的', '对的', '对呀', '对啊', '对', '是', '嗯+', '好的', '好呀', '好啊', '好', '没错',
];
const ZH_NO_WORDS: readonly string[] = ['不是', '不对', '不', '不要', '不用'];
const ZH_FRAMING_WORDS: readonly string[] = [
  '是的', '是', '对的', '对', '嗯', '呃', '额', '哦',
  '就是', '应该是', '应该填', '应该', '我说的是', '我是说', '我说',
  '没错', '好的', '好', '字母', '单词', '填的是', '填',
  '缺了', '缺', '少了', '少', '一个', '个', '里面', '里', '第一个', '空格里填', '空格是', '空格', '空',
  '我填', '我写', '我选', '写', '选', '答案是', '答案',
  '这个空', '这个单词', '这个', '这题', '这里', '喵老师', '老师',
  '那个', '我觉得', '我觉着', '我想是', '我想', '可能', '可以',
  '行', '要', '对了', '对吗', '对不对',
  '对吧', '行吗', '可以吗', '好吗', '吗', '吧', '啊', '呀', '呢', '了',
];
const ZH_REFUSAL_PARTS: readonly string[] = [
  '(?<!是)不是', '(?<!对)不对', '不选', '不填', '不写', '不要', '别', '错(?<!没错)', '没(?!错)',
];
const HELP_ZH_PARTS: readonly string[] = [
  '什么意思', '啥意思', '意思呀', '的意思', '怎么(?:读|念|做|拼|写|算)',
  '读什么', '念什么', '不(?:太)?懂', '没懂', '没明白', '听不明白', '看不明白',
  '没听懂', '没看懂', '不明白', '不会', '不知道', '翻译', '解释', '讲的是什么',
];
const HELP_EN_PARTS: readonly string[] = [
  'what.*mean', "how (?:do you|to) (?:read|pronounce|say)", 'pronounce', 'translate',
  'meaning', "don['’]?t (?:understand|know|get)", 'do not understand',
  'confused', "can['’]?t understand", 'hint',
];

const ZH_FRAMING_BY_FIRST: ReadonlyMap<string, readonly string[]> = ZH_FRAMING_WORDS.reduce((map, w) => {
  const ch = w[0]!;
  return map.set(ch, [...(map.get(ch) ?? []), w]);
}, new Map<string, readonly string[]>());

/** Linear-time match of repeated ZH_FRAMING_WORDS (positions reachable by listed words; no regex backtracking). */
export const isZhFraming = (s: string): boolean => {
  const reach = new Uint8Array(s.length + 1);
  reach[0] = 1;
  for (let i = 0; i < s.length; i++) {
    if (!reach[i]) continue;
    for (const w of ZH_FRAMING_BY_FIRST.get(s[i]!) ?? []) {
      if (i + w.length <= s.length && s.startsWith(w, i)) reach[i + w.length] = 1;
    }
  }
  return reach[s.length] === 1;
};

export const ZH_YES_RE = new RegExp(`^(?:${ZH_YES_WORDS.join('|')})[呀啊]*$`);
export const ZH_NO_RE = new RegExp(`^(?:${ZH_NO_WORDS.join('|')})$`);
export const ZH_REFUSAL_RE = new RegExp(ZH_REFUSAL_PARTS.join('|'));
export const QUESTION_MARK_RE = /[?？⁇⁈⁉‽]/;
export const ZH_ASKS_RE = new RegExp(`${QUESTION_MARK_RE.source}|吗|[对是好]吧|对不对|是不是`);
export const HELP_RE = new RegExp([...HELP_ZH_PARTS, ...HELP_EN_PARTS].join('|'), 'i');

const NAV_SKIP_LEAD = '(?:(?:yes|yeah|ok|okay|好的|好|嗯|那|走吧|继续)[，,\\s]*)*';
const NAV_SKIP_BODY = '(?:(?:go )?next(?: one)?|下一题|换下一题|继续|go on|go to the next one|skip|跳过这题|跳过)';
const NAV_SKIP_TAIL = '(?:[，,\\s]*(?:please|next(?: one)?|下一题))*[.!。！？\\s]*$';
export const NAV_SKIP_RE = new RegExp(`^${NAV_SKIP_LEAD}${NAV_SKIP_BODY}${NAV_SKIP_TAIL}`, 'i');
export const BARE_SKIP_RE = /^(?:next|skip)[.!。！\s]*$/i;

const NAV_REPEAT_LEAD = '^(?:please\\s+)?';
const NAV_REPEAT_EN_BODY = '(?:repeat(?:\\s+(?:it|that|the question))?|(?:read|say)(?:\\s+(?:it|that|the question))?\\s+again)';
const NAV_REPEAT_EN_TAIL = '(?:[，,\\s]+please)?[.!。！？\\s]*$';
const NAV_REPEAT_ZH = '^(?:请)?(?:再读(?:一遍|一次)?|重读(?:一遍|一次)?|再说一遍)(?:这题)?[.!。！？\\s]*$';
export const NAV_REPEAT_RE = new RegExp(`${NAV_REPEAT_LEAD}${NAV_REPEAT_EN_BODY}${NAV_REPEAT_EN_TAIL}|${NAV_REPEAT_ZH}`, 'i');

export const MAX_NON_RIGHT_WORDS = 40;

export const EN_ORDINAL_WORDS: ReadonlyMap<string, number> = new Map([
  ['first', 0], ['second', 1], ['third', 2], ['fourth', 3],
  ['fifth', 4], ['sixth', 5], ['seventh', 6], ['eighth', 7],
]);

export const EN_BLANK_WORDS: ReadonlySet<string> = new Set(['blank', 'black', 'plank']);

export const EN_POLITE_PHRASES: readonly (readonly string[])[] = [
  ['thank', 'you'], ['thanks'], ['please'], ['teacher'], ['老师'], ['喵老师'],
];

export const EN_Q_TAILS: readonly (readonly string[])[] = [
  ['is', 'that', 'right'], ['is', 'it', 'right'],
];

export const ZH_ORDINALS: ReadonlyMap<string, number> = new Map([
  ['一', 0], ['二', 1], ['三', 2], ['四', 3],
  ['五', 4], ['六', 5], ['七', 6], ['八', 7],
]);

export const ZH_PLAIN_OPENINGS: ReadonlySet<string> = new Set([
  '空格里填', '空格里是', '空格填', '空格是', '填', '这个空填',
]);

export const ZH_ORD_OPENING_RE = /^第([一二三四五六七八])个(?:空填|空格里?填|空是|字母是|是)$/;

// F03 invariants: random replies built from tagged pieces, so what she said is known without reading the code.

type Kind = 'letter' | 'article' | 'word' | 'refusal' | 'yes' | 'hesitation' | 'particle' | 'other';
// `loose`: written straight before the next piece, with no pause between them.
export type Token = { text: string; kind: Kind; letter?: string; loose?: boolean };
type Blank = { mask: string; key: string; word: string; wrong: string };
export type Talk = { blank: number; opener: readonly Token[]; reply: readonly Token[]; text: string; tool: boolean };

export const BLANKS: readonly Blank[] = [['c _ t', 'a', 'cat', 'o'], ['d _ g', 'o', 'dog', 'a'], ['l _ g h t', 'i', 'light', 'u'],
  ['s o _ p', 'u', 'soup', 'a'], ['_ i g', 'p', 'pig', 'b'], ['_e', 'b', 'be', 'a'], ['r _ _ _ t', 'igh', 'right', 'eee'],
  ['b _ _ k', 'oo', 'book', 'ee'], ['a _ _ l e', 'pp', 'apple', 'bb'], ['h _ _ s e', 'ou', 'house', 'ai'],
  // Their second piece sounds like a hesitation ("sunflow er", "dr um").
  ['s u n f l o w _ r', 'e', 'sunflower', 'a'], ['w a t _ r', 'e', 'water', 'a'], ['d r _ m', 'u', 'drum', 'a'],
  // Y's name is also a question word.
  ['h a p p _', 'y', 'happy', 'a'],
].map(([mask, key, word, wrong]) => ({ mask: mask!, key: key!, word: word!, wrong: wrong! }));

const NAMES: Record<string, string> = { a: 'a', b: 'bee', c: 'see', d: 'dee', e: 'e', f: 'eff', g: 'gee', h: 'aitch', i: 'eye',
  j: 'jay', k: 'kay', l: 'ell', m: 'em', n: 'en', o: 'oh', p: 'pea', q: 'queue', r: 'are', s: 'ess', t: 'tea', u: 'you', v: 'vee',
  w: 'double u', x: 'ex', y: 'why', z: 'zee' };
const of = (kind: Kind, texts: readonly string[]): Token[] => texts.map((text) => ({ text, kind }));
const AGREEING = of('yes', ['yes', 'okay', 'right', 'sure', '是', '对', '好的', '没错', '嗯']);
// "Oh, yes!" agrees; its "oh" is not the letter O.
const OH_AGREEING = of('yes', ['Oh, yes!', 'oh yeah', 'oh right', 'oh okay', 'oh sure', 'oh，对', 'oh 是的', 'oh 没错', 'o yes']);
const FRAMING = of('other', ['I think', 'it is', 'the answer is', 'is it', 'the letter', 'a letter',
  'please', 'I mean', 'thank you', 'maybe']);
const HESITATIONS = of('hesitation', ['um', 'uh', 'hmm', 'er', 'ah', '呃']);
const CHINESE = of('other', ['我觉得是', '我说', '应该是', '老师', '那个', '妈妈说', '什么是', '我不知道',
  '这个', '对吧', '是吧', '吗', '吧', '呀', '可能是', '哈哈']);
const PARTICLES = of('particle', ['啊', '额', '哦']);
const NAVIGATION = of('other', ['next', '下一题', '跳过']);
const REFUSALS = of('refusal', ['no', 'not', '不是', '不对', '别']);
const ARTICLES: Token[] = [{ text: 'a', kind: 'article', letter: 'a' }, { text: 'A', kind: 'article', letter: 'a' }, { text: 'the', kind: 'other' }];
const WRONG_WORDS = of('word', ['good', 'banana', 'dog', 'sit']);

const lettersOf = (letters: string): Token[] => [...letters].flatMap((letter) =>
  [letter, letter.toUpperCase(), NAMES[letter]!].map((text) => ({ text, kind: 'letter' as const, letter })));

export const random = (seed: number) => {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    const mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    const t = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: <T>(all: readonly T[]) => all[Math.floor(next() * all.length)]! };
};

type Random = ReturnType<typeof random>;

// Speech recognition may write the right word in two pieces, or with the letter after it.
const splits = ({ word, key }: Blank) => of('word', [...[...word.slice(1)].map((_, i) => `${word.slice(0, i + 1)} ${word.slice(i + 1)}`),
  `${word} ${key.toUpperCase()}`]);

const token = (r: Random, blank: Blank): Token => {
  const pools = [lettersOf(blank.key), lettersOf(blank.key), lettersOf(blank.wrong), lettersOf('abopuy'), lettersOf(Object.keys(NAMES).join('')), AGREEING, FRAMING,
    HESITATIONS, HESITATIONS, PARTICLES, CHINESE, ARTICLES, REFUSALS, NAVIGATION, of('word', [blank.word]), splits(blank), WRONG_WORDS];
  return r.pick(r.pick(pools));
};

const SEPARATORS = [' ', ' ', ' ', ', ', '，', '。', '? '];
const ENDS = ['', '', '', '.', '?', '。', '！'];

export const talk = (r: Random): Talk => {
  const blank = Math.floor(r.next() * BLANKS.length);
  const spec = BLANKS[blank]!;
  const opened = r.next() < 0.7 ? r.pick([spec.wrong, spec.wrong, spec.key]) : '';
  const opener: Token[] = [...opened].map((letter) => ({ text: NAMES[letter]!, kind: 'letter', letter }));
  // Some replies are only "oh" and agreement, together or apart.
  const onlyOh = r.next() < 0.08;
  const pieces = onlyOh ? [r.pick([r.pick(OH_AGREEING), { text: 'oh', kind: 'letter' as const, letter: 'o' }]), r.pick([...OH_AGREEING, ...AGREEING])]
    : Array.from({ length: 1 + Math.floor(r.next() * 6) }, () => token(r, spec));
  const gaps = pieces.slice(1).map(() => r.pick(SEPARATORS));
  const text = pieces.reduce((said, t, i) => (i ? said + gaps[i - 1] + t.text : t.text), '') + r.pick(ENDS);
  const reply = pieces.map((t, i) => ({ ...t, loose: gaps[i] === ' ' }));
  return { blank, opener, reply, text, tool: r.next() < 0.35 };
};

// Sentences printed with I and a beside the blank: not letter blanks, so main's behaviour is what must hold.
export const SENTENCES: ReadonlyArray<readonly [sentence: string, answer: string]> = [['I ____ a girl.', 'am'],
  ['I ____ a chair.', 'have'], ['I ____ a train.', 'see'], ['Hi, Maria! I ____ a sailor.', 'am'], ['I____ a snail.', 'see'],
  ['____ I a girl?', 'Am'], ['Am I a ____?', 'girl'], ['I ____ a.', 'am']];

/** Any reply, or an ordinary sentence word, said to one of those sentences. */
export const sentenceTalk = (r: Random) => {
  const said = () => [r.pick(['', '', 'I see', 'you are', 'am', 'have']), talk(r).text].filter(Boolean).join(' ');
  return { sentence: Math.floor(r.next() * SENTENCES.length), opener: r.next() < 0.5 ? said() : '', text: said(), tool: r.next() < 0.35 };
};

// B1 generator: 2-5 turn conversations on varied missing-letter blanks using tagged reply pieces (no app reader imports).
import { random } from './letter-random';

export type PieceKind = 'letter' | 'article' | 'word' | 'refusal' | 'yes' | 'hesitation' | 'doubt' | 'navigation' | 'framing' | 'question' | 'chinese';
export type Piece = { text: string; kind: PieceKind; letter?: string };
type GenBlank = { sentence: string; key: string; word: string; wrong: string; accepted: readonly string[]; evidence: string };
export type BotLineKind = 'exact' | 'paraphrase' | 'mentionOther' | 'partial' | 'zhAfter' | 'midSentence' | 'other' | 'next' | 'none';
export type GenTurn = { text: string; tool: boolean; pieces: readonly Piece[]; botLine?: BotLineKind };
type GenConvo = { blank: GenBlank; turns: readonly GenTurn[] };

const b = (sentence: string, key: string, word: string, wrong: string, evidence = '', accepted: readonly string[] = [word]): GenBlank =>
  ({ sentence, key, word, wrong, accepted, evidence });

const GEN_BLANKS: readonly GenBlank[] = [
  b('It is a c _ t.', 'a', 'cat', 'o'),
  b('This is a c _ t.', 'a', 'cat', 'o', 'This is a cat.'),
  b('This is a c_t.', 'a', 'cat', 'o'),
  b('We have a b_g.', 'a', 'bag', 'i', 'bag'),
  b('_ i g', 'p', 'pig', 'b'),
  b('It is a _ u g.', 'm', 'mug', 'r', 'mug'),
  b('Can _e go?', 'w', 'we', 'e'),
  b('I see a _ee.', 'b', 'bee', 'c', 'bee'),
  b('It is a b o _.', 'y', 'boy', 'x'),
  b('My friend is T o _.', 'm', 'Tom', 'n', 'Tom'),
  b('It is a bo_.', 'y', 'boy', 't', 'boy'),
  b('I a _ a girl.', 'm', 'am', 'n'),
  b('I a _ happy.', 'm', 'am', 'n', 'I am happy.'),
  b('This i _ a pen.', 's', 'is', 'n'),
  b('A bird i _ here.', 's', 'is', 'f', 'A bird is here.'),
  b('It is a____ apple.', 'n', 'an', 'm', 'an'),
  b('I s _ e a bird.', 'e', 'see', 'a'),
  b('I see a s _ n.', 'u', 'sun', 'o'),
  b('h _ _ s e', 'ou', 'house', 'ai'),
  b('The i _ _ a is fun.', 'de', 'idea', 'ea', 'idea'),
  b('We s__ a dog.', 'ee', 'see', 'ea'),
  b('I __e a star.', 'se', 'see', 'de'),
  b('r _ _ _ t', 'igh', 'right', 'eee', 'right'),
  b('It is a d _ _ _.', 'og', 'dog', 'at', 'dog'),
  b('We read a b__k.', 'oo', 'book', 'ee'),
  b('We a_l go home.', 'l', 'all', 'f'),
  b('It is a z _ o.', 'o', 'zoo', 'a'),
  b('It is a p i _ _ a.', 'zz', 'pizza', 'ss'),
];

const NAMES: Record<string, string> = {
  a: 'ay', b: 'bee', c: 'cee', d: 'dee', e: 'ee', f: 'ef', g: 'gee', h: 'aitch', i: 'eye',
  j: 'jay', k: 'kay', l: 'el', m: 'em', n: 'en', o: 'oh', p: 'pee', q: 'queue', r: 'are',
  s: 'es', t: 'tee', u: 'you', v: 'vee', w: 'double u', x: 'ex', y: 'why', z: 'zee',
};
const ALT_NAMES: Record<string, readonly string[]> = {
  a: ['a'], c: ['see'], e: ['e'], f: ['eff'], l: ['ell'], p: ['pea'], s: ['ess'], t: ['tea'], z: ['zed'],
};

const tag = (kind: PieceKind, texts: readonly string[]): readonly Piece[] => texts.map((text) => ({ text, kind }));
const YES = tag('yes', ['yes', 'yeah', 'okay', 'ok', 'sure', 'right', 'Oh, yes!', '对', '是的', '好的', '没错', '嗯']);
const REFUSALS = tag('refusal', ['no', 'nope', 'not', '不是', '不对', '别']);
const HESITATIONS = tag('hesitation', ['um', 'uh', 'hmm', 'er', 'ah', '呃']);
const DOUBT_TAILS = tag('doubt', ['可能吧', '吧', '我想', '应该是', '应该', '呀', '啊', '呢', '了', '可能', '我觉得', '我觉着', '我想是', '对吧', '对吗', '对不对', '是吗', 'maybe', 'I think', 'I guess', 'perhaps', 'probably']);
const NAV = tag('navigation', ['next', 'next one', 'go on', 'skip', 'please repeat', 'repeat', '下一题', '跳过', '再读一遍']);
const FRAMING = tag('framing', ['please', 'I think', 'it is', 'the letter', 'I mean']);
const OPENINGS = tag('framing', [
  'the blank is', 'blank is', 'the letter is', 'letter', 'the black is', 'the plank is',
  '空格里填', '空格是', '填', '这个空填',
]);
const ORD_OPENINGS = tag('framing', [
  'the first blank is', 'the second blank is', 'the third blank is', 'the fourth blank is',
  'the first one is', 'the second one is', '第一个空填', '第二个空填', '第三个空格里填',
]);
const UNCLEAR = tag('word', ['good', 'dog', 'cot', 'sea', 'son', 'tea', 'pee', 'sit', 'again', 'wrong', 'uh-huh']);
const QUESTIONS = tag('question', ['why', 'what does it mean', 'help', '怎么读', '什么意思', '我不知道']);
const ARTICLES = tag('article', ['a', 'an']);
const CHINESE = tag('chinese', ['我觉得是', '应该是', '老师', '那个']);
const WRONG_WORDS = UNCLEAR;
const SEPS = [' ', ' ', ', ', '，', ' - '];
const ENDS = ['', '', '', '.', '?', '？', '!', '。'];

const letterPieces = (letters: string): readonly Piece[] => [...letters].flatMap((ch) => {
  const alts = [ch, ch.toUpperCase(), NAMES[ch]!, ...(ALT_NAMES[ch] ?? [])];
  return alts.map((text) => ({ text, kind: 'letter' as const, letter: ch }));
});

type Rng = ReturnType<typeof random>;

const pickPiece = (r: Rng, blank: GenBlank): Piece => {
  const wrongLetters = letterPieces(blank.wrong);
  const keyLetters = letterPieces(blank.key);
  const allNames = Object.keys(NAMES).map((ch) => ({ text: NAMES[ch]!, kind: 'letter' as const, letter: ch }));
  const pools: readonly (readonly Piece[])[] = [
    wrongLetters, wrongLetters, keyLetters, allNames, YES, YES, REFUSALS,
    HESITATIONS, DOUBT_TAILS, NAV, FRAMING, QUESTIONS, ARTICLES, CHINESE, WRONG_WORDS, tag('word', [blank.word]),
  ];
  return r.pick(r.pick(pools));
};

const joinPieces = (r: Rng, pieces: readonly Piece[]): string =>
  pieces.reduce((acc, p, i) => (i ? acc + r.pick(SEPS) + p.text : p.text), '') + r.pick(ENDS);

const BOT_LINES: readonly BotLineKind[] = ['exact', 'paraphrase', 'mentionOther', 'partial', 'zhAfter', 'midSentence', 'other', 'next', 'none'];
const makeTurn = (r: Rng, text: string, pieces: readonly Piece[], toolProb: number): GenTurn => {
  const tool = r.next() < toolProb;
  return { text, tool, pieces, botLine: tool ? r.pick(BOT_LINES) : undefined };
};

const formatTurn = (r: Rng, blank: GenBlank): GenTurn => {
  const ord = blank.key.length > 1 && r.next() < 0.65;
  const open = r.pick(ord ? ORD_OPENINGS : OPENINGS);
  const src = r.next() < 0.6 ? blank.wrong : blank.key;
  const ch = src[Math.floor(r.next() * src.length)]!;
  const val = r.pick(letterPieces(ch));
  const roll = r.next();
  const pieces = roll < 0.25 ? [r.pick(HESITATIONS), open, val]
    : roll < 0.6 ? [r.pick(YES), open, val, r.pick(DOUBT_TAILS)]
      : [open, val];
  return makeTurn(r, joinPieces(r, pieces), pieces, 0.3);
};

const partTurn = (r: Rng, blank: GenBlank): GenTurn => {
  const src = r.next() < 0.6 ? blank.wrong : blank.key;
  const ch = src[Math.floor(r.next() * src.length)]!;
  const val = r.pick(letterPieces(ch));
  return makeTurn(r, val.text, [val], 0.3);
};

const openerTurn = (r: Rng, blank: GenBlank): GenTurn => {
  const roll = r.next();
  if (roll < 0.2) return formatTurn(r, blank);
  if (roll < 0.35 && blank.key.length > 1) return partTurn(r, blank);
  const useWrong = r.next() < 0.7;
  const src = useWrong ? blank.wrong : blank.key;
  const pieces = r.next() < 0.8 ? [...src].map((ch) => r.pick(letterPieces(ch))) : [pickPiece(r, blank)];
  return makeTurn(r, joinPieces(r, pieces), pieces, 0.35);
};

const offerConvo = (r: Rng, blank: GenBlank): GenConvo => {
  const unclearTurns = Array.from({ length: 3 }, () => {
    const p = r.pick(UNCLEAR);
    return makeTurn(r, p.text, [p], 0.2);
  });
  const replyRoll = r.next();
  const after: Piece[] = replyRoll < 0.35 ? [r.pick(YES)]
    : replyRoll < 0.55 ? [r.pick(REFUSALS)]
      : replyRoll < 0.7 ? [r.pick(HESITATIONS)]
        : replyRoll < 0.85 ? [r.pick(ORD_OPENINGS), r.pick(letterPieces(blank.wrong[0]!))]
          : [r.pick(UNCLEAR)];
  const follow = makeTurn(r, joinPieces(r, after), after, 0.3);
  const extra = r.next() < 0.5 ? [followTurn(r, blank)] : [];
  return { blank, turns: [...unclearTurns, follow, ...extra] };
};

const followTurn = (r: Rng, blank: GenBlank): GenTurn => {
  const roll = r.next();
  if (roll < 0.16) return formatTurn(r, blank);
  if (roll < 0.3 && blank.key.length > 1) return partTurn(r, blank);
  if (roll < 0.5) { const p = r.pick(YES); return makeTurn(r, p.text + r.pick(['', '.', '!', '?', '？']), [p], 0.3); }
  if (roll < 0.62) { const ps = [r.pick(HESITATIONS), r.pick(YES)]; return makeTurn(r, joinPieces(r, ps), ps, 0.3); }
  if (roll < 0.72) { const p = r.pick(NAV); return makeTurn(r, p.text, [p], 0.2); }
  const pieces = Array.from({ length: 1 + Math.floor(r.next() * 4) }, () => pickPiece(r, blank));
  return makeTurn(r, joinPieces(r, pieces), pieces, 0.35);
};

export const generateConvo = (r: Rng): GenConvo => {
  const blank = r.pick(GEN_BLANKS);
  if (r.next() < 0.15) return offerConvo(r, blank);
  const count = 2 + Math.floor(r.next() * 4);
  const turns = Array.from({ length: count }, (_, i) => (i === 0 ? openerTurn(r, blank) : followTurn(r, blank)));
  return { blank, turns };
};

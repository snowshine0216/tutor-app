// Carried-over cases from SPEC-letter-blank-confirm.md §11 and both T113 review findings files, grouped by cause.
// Expected results come strictly from the spec and PR 1 rules, not from any version of the code.

type Step = string | { tool: string };
type ExpectSaved = 'none' | 'right' | 'noWrong' | { wrong: string };
export type CarriedRow = {
  id: string;
  group: string;
  sentence: string;
  key: string;
  clue?: string;
  accepted?: readonly string[];
  hasNext?: boolean;
  steps: readonly Step[];
  saved: ExpectSaved;
  line?: RegExp;
  lineAt?: number;
};

const ASK = (letters: string) => new RegExp(`The blanks? (?:is|are) the letters? "${letters}"\\. Right\\?`);
const WHICH = /^Which letters? (?:is|are) missing\? Just tell me the letters?\.$/;
const WHICH_ANY = /Which letters? (?:is|are) missing\?/;
const NO_LINE = /^Okay\. Which letters? (?:go|goes) in the blanks?\?$/;
const UNCLEAR = /^Tell me like this: the (?:first )?blank is [ZQ]\. (?:Which letter goes in the blank|What is the first missing letter)\?$/;

const r = (
  id: string, group: string, sentence: string, key: string, steps: readonly Step[], saved: ExpectSaved,
  extra: Pick<CarriedRow, 'clue' | 'accepted' | 'hasNext' | 'line' | 'lineAt'> = {},
): CarriedRow => ({ id, group, sentence, key, steps, saved, ...extra });

const t = (tool: string): Step => ({ tool });

export const CARRIED_ROWS: readonly CarriedRow[] = [
  // Group 1: Repeated / doubled short letter names and word questions
  r('dup-ee-yes', 'dup-name', 'Can _e go?', 'w', ['ee ee', 'yes'], { wrong: 'e' }, { clue: 'we', accepted: ['we'], line: ASK('E'), lineAt: 0 }),
  r('dup-ee-next', 'dup-name', 'Can _e go?', 'w', ['ee ee', 'next'], 'none', { clue: 'we', accepted: ['we'], hasNext: true, line: ASK('E'), lineAt: 0 }),
  r('dup-ee-tool', 'dup-name', 'Can _e go?', 'w', [t('ee ee'), 'yes'], { wrong: 'e' }, { clue: 'we', accepted: ['we'], line: ASK('E'), lineAt: 0 }),
  r('dup-es-yes', 'dup-name', 'He _s my friend.', 'i', ['es es', 'yes'], { wrong: 's' }, { clue: 'is', accepted: ['is'], line: ASK('S'), lineAt: 0 }),
  r('dup-es-next', 'dup-name', 'He _s my friend.', 'i', ['es es', 'next'], 'none', { clue: 'is', accepted: ['is'], hasNext: true, line: ASK('S'), lineAt: 0 }),
  r('dup-cee-yes', 'dup-name', 'I see a _ee.', 'b', ['cee cee', 'yes'], { wrong: 'c' }, { clue: 'bee', accepted: ['bee'], line: ASK('C'), lineAt: 0 }),
  r('dup-cee-next', 'dup-name', 'I see a _ee.', 'b', ['cee cee', 'next'], 'none', { clue: 'bee', accepted: ['bee'], hasNext: true, line: ASK('C'), lineAt: 0 }),
  r('dup-ss-is', 'dup-name', 'This i _ a cat.', 's', ['S S'], 'right'),
  r('dup-es-single', 'dup-name', 'This i _ a cat.', 's', ['es'], 'none', { line: ASK('S') }),
  r('dup-ess-single', 'dup-name', 'This i _ a cat.', 's', ['ess'], 'none', { line: ASK('S') }),
  r('dup-nn-in', 'dup-name', 'It is i _ a box.', 'n', ['N N'], 'right'),
  r('dup-ss-pet', 'dup-name', 'A cat i _ a pet.', 's', ['S S'], 'right'),
  r('dup-dee-ee', 'dup-name', 'The i _ _ a is big.', 'de', ['dee ee', 'yes'], 'right', { line: ASK('D, E'), lineAt: 0 }),
  r('dup-idea-idea', 'dup-name', 'The i _ _ a is big.', 'de', ['idea, idea'], 'right'),
  r('dup-um-idea', 'dup-name', 'The i _ _ a is big.', 'de', ['um, idea'], 'right'),
  r('dup-bee-ee', 'dup-name', 'This is a c_t.', 'a', ['bee', 'ee', 'yes'], { wrong: 'e' }, { clue: 'cat', accepted: ['cat'], line: ASK('E'), lineAt: 1 }),
  r('dup-eff-ef', 'dup-name', 'We a_l go home.', 'l', ['eff', 'ef'], 'none', { clue: 'all', accepted: ['all'], line: ASK('F'), lineAt: 0 }),
  r('dup-eff-um-ef', 'dup-name', 'We a_l go home.', 'l', ['eff', 'um, ef', 'yes'], { wrong: 'f' }, { clue: 'all', accepted: ['all'], line: ASK('F'), lineAt: 1 }),
  r('dup-bee-ef-yes', 'dup-name', 'We a_l go home.', 'l', ['bee', 'ef', 'yes'], { wrong: 'f' }, { clue: 'all', accepted: ['all'], line: ASK('F'), lineAt: 1 }),
  r('dup-bee-bee-next', 'dup-name', 'I see a _ee.', 'b', ['bee bee', 'next'], 'noWrong', { clue: 'bee', accepted: ['bee'], hasNext: true }),
  r('dup-tea-tea-next', 'dup-name', 'I see a _ea.', 't', ['tea tea', 'next'], 'noWrong', { clue: 'tea', accepted: ['tea'], hasNext: true }),

  // Group 2: Stale pending answer after repeat, hesitation, question mark, navigation, or help
  r('stale-ee-repeat', 'stale', 'Can _e go?', 'w', ['ee ee', 'please repeat', 'yes'], 'none', { clue: 'we', accepted: ['we'], line: ASK('E'), lineAt: 0 }),
  r('stale-cee-repeat', 'stale', 'I see a _ee.', 'b', ['cee cee', 'please repeat', 'yes'], 'none', { clue: 'bee', accepted: ['bee'], line: ASK('C'), lineAt: 0 }),
  r('stale-ee-qmark', 'stale', 'Can _e go?', 'w', ['ee ee', 'yes?', 'yes'], { wrong: 'e' }, { clue: 'we', accepted: ['we'], line: ASK('E'), lineAt: 0 }),
  r('stale-dee-next', 'stale', 'It is a _ n t.', 'a', ['bee', 'dee next', 'yes'], 'none', { hasNext: true }),
  r('stale-um-b-why', 'stale', 'It is a c _ t.', 'a', ['um, b', 'why', 'yes'], 'none'),
  r('stale-ay-why', 'stale', 'This is a c_t.', 'a', ['ay', 'why?', 'yes'], 'none', { clue: 'cat', accepted: ['cat'] }),
  r('stale-bee-why', 'stale', 'This is a c_t.', 'a', ['bee', 'why?', 'yes'], 'none', { clue: 'cat', accepted: ['cat'] }),
  r('stale-ay-next', 'stale', 'It is a c _ t.', 'a', ['ay, cat', 'ay next', 'yes'], 'noWrong', { hasNext: true }),
  r('stale-cat-next', 'stale', 'It is a c _ t.', 'cat', ['C. A. T，对吗', 'next'], 'noWrong', { hasNext: true }),
  r('stale-tea-next', 'stale', 'It is _ e a and a dog.', 't', ['tea, T', 'next'], 'noWrong', { hasNext: true }),
  r('stale-are-tool-next', 'stale', 'A _ e you a boy?', 'Are', [t('are, Are'), 'next'], 'noWrong', { hasNext: true }),
  r('stale-bee-zh-next', 'stale', '_ e e', 'bee', ['b, bee', '下一题'], 'noWrong', { accepted: ['bee'], hasNext: true }),
  r('stale-lw-again', 'stale', 'Look _ t a cat.', 'at', ['yes, A - tee', 'oh, ell, double u', 'again'], 'noWrong'),
  r('stale-car-wrong', 'stale', "It's a c _ r.", 'car', ['oh, ay 下一题', 'oh, bee en', 'wrong'], 'noWrong', { accepted: ['car'], hasNext: true }),
  r('stale-away-thinkso', 'stale', 'Go a _ a y.', 'w', ['it is w, away?', 'um, c, right?', 'I think so'], 'noWrong', { accepted: ['away'] }),
  r('stale-oh-yes', 'stale', 'I see a b o _.', 'boy', ['C A T', 'Oh, yes!'], 'none', { line: UNCLEAR, lineAt: 0 }),
  r('stale-yes', 'stale', 'I see a b o _.', 'boy', ['C A T', 'yes'], 'none', { line: UNCLEAR, lineAt: 0 }),

  // Group 3: check_answer channel consistency
  r('tool-bee-um-ee', 'tool', 'It is a c _ t.', 'a', [t('bee'), t('um, ee'), 'yes'], { wrong: 'e' }, { clue: 'It is a cat.', line: ASK('E'), lineAt: 1 }),
  r('tool-spoken-bee-um-ee', 'tool', 'It is a c _ t.', 'a', ['bee', t('um, ee'), 'yes'], { wrong: 'e' }, { clue: 'It is a cat.', line: ASK('E'), lineAt: 1 }),
  r('tool-duck-um-el', 'tool', 'd _ c k', 'u', [t('bee'), t('um, el'), 'yes'], { wrong: 'l' }, { line: ASK('L'), lineAt: 1 }),
  r('tool-ct-ay-um-ef', 'tool', 'This is a c_t.', 'a', [t('ay'), t('um, ef'), 'yes'], { wrong: 'f' }, { clue: 'cat', accepted: ['cat'], line: ASK('F'), lineAt: 1 }),
  r('tool-bee-ee-yes', 'tool', 'This is a c_t.', 'a', ['bee', t('ee'), 'yes'], { wrong: 'e' }, { clue: 'cat', accepted: ['cat'], line: ASK('E'), lineAt: 1 }),
  r('tool-em-why-yes', 'tool', 'I a _ a girl.', 'm', [t('em'), t('why'), 'yes'], 'none', { clue: 'I am a girl.', accepted: ['am'] }),

  // Group 4: Refusals, corrections, hyphens and whole-word spelling
  r('ref-tom-right', 'refusal', 'My name is T o _.', 'm', ['M, Tom'], 'right', { clue: 'Tom', accepted: ['Tom'] }),
  r('ref-tom-no-b', 'refusal', 'My name is T o _.', 'm', ['en', 'no, B'], 'none', { clue: 'Tom', accepted: ['Tom'], line: ASK('B'), lineAt: 1 }),
  r('ref-tom-mean-b', 'refusal', 'My name is T o _.', 'm', ['en', 'I mean B'], 'none', { clue: 'Tom', accepted: ['Tom'], line: ASK('B'), lineAt: 1 }),
  r('ref-aem-um', 'refusal', 'I a _ a girl.', 'am', ['A-em'], 'right'),
  r('ref-ohen-no', 'refusal', 'The cat is o _ a box.', 'on', ['oh-en'], 'right'),
  r('ref-ohex-no', 'refusal', 'It is a o _.', 'ox', ['oh-ex'], 'right'),
  r('ref-aem-space-no', 'refusal', 'I a _ a girl.', 'm', ['a em'], 'right', { clue: 'I am a girl.', accepted: ['am'] }),
  r('ref-am-ctrl-no', 'refusal', 'I _ m a girl.', 'am', ['a em'], 'right'),
  r('ref-no-see-ay-tea', 'refusal', 'I see a c _ t.', 'a', ['no, see ay tea', 'yes'], 'noWrong', { clue: 'I see a cat.', accepted: ['cat'] }),
  r('ref-not-a-cat', 'refusal', 'It is a c _ t.', 'a', ['not a cat', 'yes'], 'none', { clue: 'cat', line: UNCLEAR, lineAt: 0 }),

  // Group 5: Homophones / same-sounding words
  r('hom-see-sea-1', 'homophone', 'We s__ a cat.', 'ee', ['sea', 'yes'], 'none', { line: WHICH, lineAt: 0 }),
  r('hom-see-sea-2', 'homophone', 'I s_e a cat.', 'e', ['sea', 'yes'], 'none', { line: WHICH, lineAt: 0 }),
  r('hom-see-see-3', 'homophone', 'I __e a cat.', 'se', ['see'], 'right'),
  r('hom-sun-son-1', 'homophone', 'I see a s _ n.', 'u', ['son'], 'none', { line: WHICH }),
  r('hom-sun-son-2', 'homophone', 'I see a s u _.', 'n', ['son'], 'none', { line: WHICH }),
  r('hom-tea-sea', 'homophone', 'It is a _ e a.', 't', ['sea', 'yes'], { wrong: 's' }, { line: ASK('S'), lineAt: 0 }),

  // Group 6: Over-accepted forms, clues, sentence keys, articles and unclear fillers
  r('ovr-is-um', 'over', 'This i _ a cat.', 's', ['um, is'], 'right'),
  r('ovr-is-dup', 'over', 'This i _ a cat.', 's', ['is, is'], 'right'),
  r('ovr-is-mixed', 'over', 'This i _ a cat.', 's', ['I S, is'], 'right'),
  r('ovr-is-eye-ess', 'over', 'This i _ a cat.', 's', ['eye ess'], 'right'),
  r('ovr-is-sent', 'over', 'This i _ a cat.', 's', ['This is a cat.', 'yes'], 'noWrong'),
  r('ovr-air-oh', 'over', 'The a i _ is cold.', 'air', ['oh, air!'], 'right'),
  r('ovr-sentkey-cat1', 'over', 'A c a _ is big.', 'A cat is big.', ['cat'], 'right'),
  r('ovr-sentkey-cat2', 'over', 'I am _ a t.', 'I am cat.', ['cat'], 'right'),
  r('ovr-sentkey-asleep', 'over', 'He is _ s l e e p.', 'He is asleep.', ['asleep'], 'right'),
  r('ovr-sentkey-spelled', 'over', 'He is _ s l e e p.', 'He is asleep.', ['a s l e e p', 'yes'], 'right'),
  r('ovr-echo-it', 'over', '_t is a cat.', 'it', ['it is a cat.'], 'noWrong'),
  r('ovr-echo-dog', 'over', 'Is _ t a dog?', 'i', ['Is it a dog?'], 'noWrong'),
  r('ovr-am-joined', 'over', 'I a __ a girl.', 'm', ['am'], 'noWrong'),
  r('ovr-at-joined', 'over', 'Look a ____ a cat.', 't', ['at'], 'noWrong'),
  r('ovr-ant-joined', 'over', 'It is an _ _ t', 'an', ['ant'], 'noWrong'),
  r('ovr-eat-joined', 'over', '____ I _ _ t?', 'ea', ['eat'], 'noWrong'),
  r('ovr-amy-my', 'over', 'I am A m _.', 'y', ['my'], 'none', { clue: 'Amy', accepted: ['Amy'], line: UNCLEAR }),
  r('ovr-amy-em-why', 'over', 'I am A m _.', 'y', ['em why', 'yes'], 'none', { clue: 'Amy', accepted: ['Amy'], line: UNCLEAR, lineAt: 0 }),
  r('ovr-ate-tea', 'over', 'We a _ e a cake.', 't', ['T E A'], 'none', { clue: 'We ate a cake.', accepted: ['ate'], line: UNCLEAR }),
  r('ovr-cat-acat', 'over', 'It is a c _ t.', 'a', ['acat'], 'none', { clue: 'cat', accepted: ['cat'], line: UNCLEAR }),
  r('ovr-ants-nts', 'over', 'I see a n _ s.', 't', ['en tea ess', 'yes'], 'noWrong', { clue: 'ants', accepted: ['ants'] }),
  r('ovr-cat-dog', 'over', 'It is a c _ t.', 'a', ['dog'], 'none', { clue: 'It is a cat.', line: UNCLEAR }),
  r('ovr-uh-huh', 'over', 'It is a c _ t.', 'a', ['uh-huh', 'yes'], 'none', { line: UNCLEAR, lineAt: 0 }),
  r('ovr-ant-aant', 'over', 'That is a _ n t.', 'a', ['That is a a n t', 'yes'], 'noWrong'),
  r('ovr-cat-spelled', 'over', 'It is a c _ t.', 'cat', ['a see ay tea', 'see ay tea'], 'right', { clue: 'It is a cat.' }),
  r('ovr-on-oo', 'over', 'The cat is _ n a box.', 'o', ['oh en', 'O O'], 'right'),
  r('ovr-an-an', 'over', 'I see an __t.', 'an', ['ay en tea', 'A, N.'], 'right'),

  // Group 7: Long blanks, wrong pairs and special keys
  r('long-dog-og', 'long', 'It is a d ___.', 'dog', ['og'], 'right'),
  r('long-bird-ird', 'long', 'It is a b ____.', 'bird', ['ird'], 'right'),
  r('long-cat-at', 'long', 'I have a c ___ .', 'cat', ['at'], 'right', { clue: 'cat' }),
  r('long-can-an', 'long', 'I c ____ see a cat.', 'can', ['an'], 'right'),
  r('long-leaf-el', 'long', 'It is a ___ e a f.', 'leaf', ['el', 'yes'], 'right', { clue: 'leaf', accepted: ['leaf', 'l'], line: ASK('L'), lineAt: 0 }),
  r('long-am-em', 'long', 'I _ m a girl.', 'a', ['em', 'yes'], { wrong: 'm' }, { accepted: ['am'], line: ASK('M'), lineAt: 0 }),
  r('long-on-ohem', 'long', 'The cat is _ n a box.', 'on', ['oh em', 'yes'], 'none', { line: UNCLEAR, lineAt: 0 }),
  r('long-cat-a', 'long', 'It is a c __ t.', 'cat', ['a'], 'right', { accepted: ['a'] }),
  r('long-boy-cat-why', 'long', 'I see a b o _.', 'boy', ['C A T', 'why', 'yes'], 'right', { line: UNCLEAR, lineAt: 0 }),
  r('long-boy-why-why', 'long', 'It is a bo_.', 'y', ['why', 'why', 'yes'], 'right', { clue: 'boy', accepted: ['boy'] }),
];

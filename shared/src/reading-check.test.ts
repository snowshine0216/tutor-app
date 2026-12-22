import { describe, expect, it } from 'vitest';
import { answerIn, assessReadingAnswer, buildEnglishFillSpec, judgeReading, type KeyedReading } from './reading-check';

const family = { options: ['sister', 'grandfather', 'uncle'], answer: 'grandfather' };
const rooms = { options: ['dining room', 'bathroom', 'bedroom'], answer: 'dining room' };
const kin = { options: ['grandmother', 'grandfather', 'father'], answer: 'father' };
const sum = { options: [], answer: '13', check: { kind: 'arith' as const, expr: '8+5' } };
const cmp = { options: [], answer: '>', check: { kind: 'compare' as const, left: '9', right: '6+2' } };

describe('answerIn (D68: her answer in what she said)', () => {
  it('finds the one printed option she names, as a whole word', () => {
    expect(answerIn(family, 'Is that correct to select grandfather?')).toBe('grandfather');
    expect(answerIn(kin, 'is it grandmother')).toBe('grandmother');
    expect(answerIn(kin, 'father 对吗？')).toBe('father');
    expect(answerIn(rooms, 'I think dining room')).toBe('dining room');
    expect(answerIn({ options: ['in', 'on', 'under'], answer: 'on' }, 'I think on')).toBe('on'); // not the "in" of think
    expect(answerIn({ options: ['apple', 'apple pie', 'pie'], answer: 'pie' }, 'apple pie please')).toBe('apple pie');
  });
  it('a letter on its own names a labelled option', () => {
    expect(answerIn({ options: ['A. This', 'B. These'], answer: 'B. These' }, 'B')).toBe('B. These');
  });
  it('two options or none named is no answer', () => {
    expect(answerIn(family, 'sister or uncle?')).toBeNull();
    expect(answerIn(family, 'what does father mean?')).toBeNull();
    expect(answerIn(family, '这题什么意思？')).toBeNull();
  });
  it('a help question that names an option is not an answer, but an option worded as a question is', () => {
    expect(answerIn(family, 'what does grandfather mean?')).toBeNull();
    expect(answerIn(family, 'grandfather 是什么意思？')).toBeNull();
    expect(answerIn({ options: ['What colour is it?', 'How old are you?'], answer: 'How old are you?' }, 'How old are you?')).toBe('How old are you?');
  });
  it('a maths question takes a lone number or sign', () => {
    expect(answerIn(sum, '是13吗？')).toBe('13');
    expect(answerIn(sum, '8加5是13还是14？')).toBeNull();
    expect(answerIn(cmp, '填大于号对吗')).toBe('>');
  });
  it('a question without options or maths has no answer in free words', () => {
    expect(answerIn({ options: [], answer: '太阳' }, '是太阳吗')).toBeNull();
  });
});

describe('judgeReading (D68: code decides, never a model)', () => {
  it('marks the option against the key and names the right one', () => {
    expect(judgeReading(family, 'grandfather')).toEqual({ answer: 'grandfather', right: true, correct: 'grandfather' });
    expect(judgeReading(family, 'Uncle.')).toEqual({ answer: 'uncle', right: false, correct: 'grandfather' });
  });
  it('maths goes by the calculator answer', () => {
    expect(judgeReading(sum, '13')).toMatchObject({ right: true });
    expect(judgeReading(sum, '14')).toMatchObject({ right: false, correct: '13' });
    expect(judgeReading(cmp, '<')).toMatchObject({ right: false, correct: '>' });
  });
  it('text answers match the key; no key means no verdict', () => {
    expect(judgeReading({ options: [], answer: '太阳' }, '太阳')).toMatchObject({ right: true });
    expect(judgeReading({ options: [], answer: '太阳' }, '时间')).toMatchObject({ right: false });
    expect(judgeReading({ ...family, answer: '' }, 'grandfather')).toBeNull();
    expect(judgeReading(family, '  ')).toBeNull();
  });
});

describe('constrained English fill-in evidence and checking', () => {
  const mkFill = (sentence: string, answer: string, accepted: string[] = [], evidence = ''): KeyedReading => {
    const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, accepted, evidence });
    return { sentence, options: [], answer: answerSpec.kind === 'english-fill' ? answerSpec.answer : '', answerSpec };
  };

  it('accepts Q5/Q13 polite dialogue replies inside Chinese speech and equivalent polite phrasing', { meta: { guards: ['R123.1'] } }, () => {
    const q = mkFill('A: Can I have some water, please? B: ___', 'Sure, here you are.', ['Here you are.']);
    expect(q.answerSpec?.kind).toBe('english-fill');
    for (const said of ['Sure, here you are', '我觉得是 Sure, here you are 对吗', 'Here you are.', 'Of course, here you are!']) {
      const a = answerIn(q, said);
      expect(a).not.toBeNull();
      expect(judgeReading(q, a!)).toMatchObject({ right: true });
    }
    const incomplete = answerIn(q, 'Here you');
    expect(incomplete).not.toBeNull();
    expect(judgeReading(q, incomplete!)).toMatchObject({ right: false });
  });

  it('accepts Q14 auxiliary fill-in with Do, I do, Yes I do, and repeated-context blanks', { meta: { guards: ['R123.2'] } }, () => {
    const q1 = mkFill('A: Do you like apples? B: Yes, I ___.', 'do');
    const q2 = mkFill('___ you like apples? Yes, I ___.', 'Do');
    expect(q1.answerSpec?.kind).toBe('english-fill');
    expect(q2.answerSpec?.kind).toBe('english-fill');
    for (const q of [q1, q2]) {
      for (const said of ['Do', 'do 对吗', 'I do', 'Yes, I do', '我觉得填 do']) {
        const a = answerIn(q, said);
        expect(a).not.toBeNull();
        expect(judgeReading(q, a!)).toMatchObject({ right: true });
      }
      const wrong = answerIn(q, 'Does 对吗');
      expect(wrong).not.toBeNull();
      expect(judgeReading(q, wrong!)).toMatchObject({ right: false });
    }
  });

  it('checks missing-letter questions (initial, middle, final, multi-letter), spaced letters, full words, and wrong letters', { meta: { guards: ['R123.3'] } }, () => {
    const soup = mkFill('Look and complete the word: sou___', 'p', ['soup']);
    const initial = mkFill('Complete the word: ___at', 'cat');
    const middle = mkFill('Complete the word: c___t', 'a', ['cat']);
    const tongue = mkFill('Complete the word: t__gue', 'tongue', ['on']);
    expect(soup.answerSpec?.kind).toBe('english-fill');
    expect(initial.answerSpec?.kind).toBe('english-fill');
    expect(middle.answerSpec?.kind).toBe('english-fill');
    expect(tongue.answerSpec?.kind).toBe('english-fill');

    for (const said of ['p', 'P 对吗', '填 p', 'soup', 'S O U P', 's-o-u-p']) {
      const a = answerIn(soup, said);
      expect(a).not.toBeNull();
      expect(judgeReading(soup, a!)).toMatchObject({ right: true });
    }
    expect(judgeReading(initial, answerIn(initial, 'c')!)).toMatchObject({ right: true });
    expect(judgeReading(initial, answerIn(initial, 'cat')!)).toMatchObject({ right: true });
    expect(judgeReading(middle, answerIn(middle, 'a')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 'tongue')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 'on')!)).toMatchObject({ right: true });
    expect(judgeReading(tongue, answerIn(tongue, 't o n g u e')!)).toMatchObject({ right: true });

    const wrongLetter = answerIn(soup, 'b 对吗');
    expect(wrongLetter).not.toBeNull();
    expect(judgeReading(soup, wrongLetter!)).toMatchObject({ right: false });
  });

  it('checks Q17 passage comprehension words with singular/plural equivalents', { meta: { guards: ['R123.4'] } }, () => {
    const q = mkFill('Amy likes oranges very much. What fruit does Amy like? ___', 'orange', [], 'Amy likes oranges');
    expect(q.answerSpec?.kind).toBe('english-fill');
    for (const said of ['Orange', 'oranges', 'an orange', '我觉得是 orange']) {
      const a = answerIn(q, said);
      expect(a).not.toBeNull();
      expect(judgeReading(q, a!)).toMatchObject({ right: true });
    }
    const wrong = answerIn(q, 'apple 对吗');
    expect(wrong).not.toBeNull();
    expect(judgeReading(q, wrong!)).toMatchObject({ right: false });
  });

  it('rejects Chinese fills (R76), ambiguous open fills, unrelated multi-blanks, and inconsistent pattern keys', { meta: { guards: ['R123.5'] } }, () => {
    expect(buildEnglishFillSpec({
      subject: 'chinese', kind: 'fill', sentence: '“明、晚、昨、春”都含有“日”字，意思都和___有关。', options: [], answer: '时间',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'I like ___.', options: [], answer: 'apples',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'My name is ___ and I am ___ years old.', options: [], answer: 'Tom',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'Complete: sou___', options: [], answer: 'banana',
    })).toEqual({ kind: 'unresolved' });
  });

  it('treats negation, competing guesses, and noisy uncertain interpretations as confirm-first, never false misses', { meta: { guards: ['R124.1'] } }, () => {
    const soup = mkFill('Look and complete: sou___', 'p', ['soup']);
    expect(answerIn(soup, 'not p')).toBeNull();
    expect(answerIn(soup, '不是 b')).toBeNull();
    expect(answerIn(soup, 'p or b')).toBeNull();
    expect(answerIn(soup, 'p 还是 b')).toBeNull();
    expect(assessReadingAnswer(soup, 'p or b')).toMatchObject({ kind: 'confirm', reason: 'ambiguous' });
    expect(assessReadingAnswer(soup, 'not p')).toMatchObject({ kind: 'confirm', reason: 'negated' });
    expect(assessReadingAnswer(soup, 'bee')).toMatchObject({ kind: 'confirm', reason: 'uncertain' });
    expect(assessReadingAnswer(soup, 'before 是什么意思，是 orange 吗')).toEqual({ kind: 'none' });
  });

  it('F1: resolves spaced spelling masks (s o u ____, o r a n _ e, s a l _ _, m _ a t) with a context blank and sensory/taste dialogue fills', { meta: { guards: ['R131.1'] } }, () => {
    const spacedSoup = mkFill('Write the missing letter. s o u ____ . Have some more ____, please.', 'p');
    const spacedSoupFull = mkFill('Write the missing letter. s o u ____ . Have some more ____, please.', 'soup');
    const spacedOrange = mkFill('Complete: o r a n _ e', 'g');
    const spacedSalad = mkFill('Complete: s a l _ _', 'salad');
    const spacedMeat = mkFill('Complete: m _ a t', 'e');
    const taste = mkFill('A: What do you taste with? B: I taste with my ___.', 'tongue');

    for (const q of [spacedSoup, spacedSoupFull]) {
      expect(q.answerSpec?.kind).toBe('english-fill');
      expect(assessReadingAnswer(q, 'P 对吗？')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
      expect(assessReadingAnswer(q, 'soup')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
      expect(assessReadingAnswer(q, 'S O U P')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
      expect(assessReadingAnswer(q, 'b 对吗？')).toMatchObject({ kind: 'verdict', verdict: { right: false } });
    }
    expect(assessReadingAnswer(spacedOrange, 'g')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedOrange, 'orange')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedSalad, 'a d')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedSalad, 'salad')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedMeat, 'e')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedMeat, 'meat')).toMatchObject({ kind: 'verdict', verdict: { right: true } });

    expect(taste.answerSpec?.kind).toBe('english-fill');
    expect(assessReadingAnswer(taste, 'tongue')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(taste, 'my tongue')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(taste, 'nose 对吗')).toMatchObject({ kind: 'verdict', verdict: { right: false } });
  });

  it('F2: rejects trailing negation ("I do not."), question echoes ("Do you like pears?"), unsupported accepted variants ("bread" for orange), and open name prompts', { meta: { guards: ['R131.2'] } }, () => {
    const doQ = mkFill('Do you like pears? Yes, I ___.', 'do');
    expect(assessReadingAnswer(doQ, 'I do not.')).toMatchObject({ kind: 'confirm', reason: 'negated' });
    expect(answerIn(doQ, 'I do not.')).toBeNull();
    expect(assessReadingAnswer(doQ, 'Do you like pears?')).toEqual({ kind: 'none' });
    expect(answerIn(doQ, 'Do you like pears?')).toBeNull();
    expect(assessReadingAnswer(doQ, 'Do you like')).toEqual({ kind: 'none' });

    // Unsupported model-supplied accepted variant ("bread") must be dropped
    const fruitQ = mkFill('Mia likes oranges. What fruit does Mia like? ____', 'orange', ['bread', 'oranges'], 'Mia likes oranges');
    expect(fruitQ.answerSpec?.kind).toBe('english-fill');
    expect(assessReadingAnswer(fruitQ, 'bread')).toMatchObject({ kind: 'verdict', verdict: { right: false } });
    expect(assessReadingAnswer(fruitQ, 'oranges')).toMatchObject({ kind: 'verdict', verdict: { right: true } });

    // Open personal name / age / preference prompts stay unresolved so another valid name is never marked wrong
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'A: What is your name? B: My name is ___.', options: [], answer: 'Tom',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'A: How old are you? B: I am ___ years old.', options: [], answer: 'seven',
    })).toEqual({ kind: 'unresolved' });
  });

  it('F1/F2/F9 review counterexamples: framed spaced pairs, no-prefix sensory dialogue, negated confirmation, open dialogues, echoes, navigation fillers, and pronoun help extraction', { meta: { guards: ['R134.1'] } }, async () => {
    const { extractMeaningWord, extractPronounceWord } = await import('./reading-check');

    // F1: framed spaced pairs ("a d 对吗？", "我觉得是 a d") on s a l _ _ must score right, not mark 'd' wrong
    const spacedSalad = mkFill('Complete: s a l _ _', 'salad');
    expect(assessReadingAnswer(spacedSalad, 'a d 对吗？')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(spacedSalad, '我觉得是 a d')).toMatchObject({ kind: 'verdict', verdict: { right: true } });

    // F1: two independent blanks ("I ___ a ___.") must NOT become a missing-letters mask
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'I ___ a ___.', options: [], answer: 'ia',
    })).toEqual({ kind: 'unresolved' });

    // F1: factual sensory dialogue without A:/B: prefix or evidence still resolves
    const tasteNoPrefix = mkFill('What do you taste with? I taste with my ___.', 'tongue');
    expect(tasteNoPrefix.answerSpec?.kind).toBe('english-fill');
    expect(assessReadingAnswer(tasteNoPrefix, 'tongue')).toMatchObject({ kind: 'verdict', verdict: { right: true } });

    // F2: "No, I do." must NOT score right; confirmed judgeReading on "I do not." / "不是 orange" must NEVER score right
    const doQ = mkFill('Do you like pears? Yes, I ___.', 'do');
    expect(assessReadingAnswer(doQ, 'No, I do.')).toMatchObject({ kind: 'confirm', reason: 'negated' });
    expect(judgeReading(doQ, 'I do not.')).toMatchObject({ right: false });
    expect(judgeReading(doQ, 'No, I do.')).toMatchObject({ right: false });

    const fruitQ = mkFill('Mia likes oranges. What fruit does Mia like? ____', 'orange', [], 'Mia likes oranges');
    expect(judgeReading(fruitQ, '不是 orange')).toMatchObject({ right: false });

    // F2: open personal dialogues (colour preference, best friend) stay unresolved so valid answers are never marked wrong
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'A: What colour do you like? B: I like ___.', options: [], answer: 'red',
    })).toEqual({ kind: 'unresolved' });
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'A: Who is your best friend? B: My best friend is ___.', options: [], answer: 'Lily',
    })).toEqual({ kind: 'unresolved' });

    // F2: short stem echoes ("Yes, I") and interrogative frame echoes ("Do you like bananas?") return none, never wrong
    expect(assessReadingAnswer(doQ, 'Yes, I')).toEqual({ kind: 'none' });
    expect(assessReadingAnswer(doQ, 'Do you like bananas?')).toEqual({ kind: 'none' });

    // F2/F3: navigation/affirmative fillers ("Yes.", "skip", "next one") on non-Yes/No fill return none, never wrong
    for (const nav of ['Yes', 'Yes.', 'No.', 'skip', 'next one']) {
      expect(assessReadingAnswer(fruitQ, nav)).toEqual({ kind: 'none' });
    }

    // F9: generic pronouns/determiners must NOT be extracted as meaning/pronunciation target words
    expect(extractMeaningWord('what does it mean?')).toBeNull();
    expect(extractMeaningWord('what does this mean?')).toBeNull();
    expect(extractMeaningWord('what does the word before mean?')).toBe('before');
    expect(extractPronounceWord('how do you read this word?')).toBeNull();
    expect(extractPronounceWord('how do you pronounce the word before?')).toBe('before');
  });

  it('Cycle 2 F2 counterexamples: rejects negated/competing judgeReading across math & fills, blocks single-letter matches in multi-word phrases, and ignores punctless interrogative echoes', { meta: { guards: ['R135.1'] } }, () => {
    const mathQ: KeyedReading = { sentence: '8 - 2 = ___', options: [], answer: '6', check: { kind: 'arith', expr: '8-2' } };
    expect(judgeReading(mathQ, '不是 6')).toMatchObject({ right: false });
    expect(judgeReading(mathQ, '6 or 7')).toMatchObject({ right: false });

    const soupQ = mkFill('Write the missing letter. s o u ____ . Have some more ____, please.', 'p');
    const fruitQ = mkFill('Mia likes oranges. What fruit does Mia like? ____', 'orange', [], 'Mia likes oranges');
    expect(judgeReading(soupQ, 'p or b')).toMatchObject({ right: false });
    expect(judgeReading(fruitQ, 'orange 还是 apple')).toMatchObject({ right: false });

    // Single-letter key must NOT match inside multi-word English phrases
    const catQ = mkFill('Complete: c _ t', 'a');
    const milkQ = mkFill('Complete: m _ l k', 'i');
    expect(assessReadingAnswer(catQ, 'a dog')).toMatchObject({ kind: 'verdict', verdict: { right: false } });
    expect(assessReadingAnswer(milkQ, 'I guess o')).toMatchObject({ kind: 'confirm', reason: 'uncertain' });
    expect(assessReadingAnswer(soupQ, 'b and p')).toMatchObject({ kind: 'confirm', reason: 'ambiguous' });
    // Single-letter key still matches lone letter or Chinese-framed lone letter
    expect(assessReadingAnswer(catQ, 'a 对吗')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
    expect(assessReadingAnswer(soupQ, '填 p')).toMatchObject({ kind: 'verdict', verdict: { right: true } });

    // ASR-punctless interrogative echo returns none, never wrong
    const doQ = mkFill('Do you like pears? Yes, I ___.', 'do');
    expect(assessReadingAnswer(doQ, 'Do you like bananas')).toEqual({ kind: 'none' });
  });

  it('Cycle 3 D3/D4/D8 counterexamples: rejects ungrounded multi-word open dialogues, competing and/和/juxtaposed guesses, 不要 negation, and contradictory fullMatch evidence', { meta: { guards: ['R136.1'] } }, () => {
    // D3: open-ended dialogues stay unresolved even with A:/B: and 2+ answer words
    for (const [sentence, answer] of [
      ['A: What is your hobby? B: ___', 'playing football'],
      ['A: What do you do after school? B: ___', 'I play football'],
      ['A: How are you? B: ___', 'I am fine'],
    ] as const) {
      expect(buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer })).toEqual({ kind: 'unresolved' });
    }

    // D4: competing guesses with 和 / and / juxtaposed nouns and 不要 negation never score right
    const mathQ: KeyedReading = { sentence: '8 - 2 = ___', options: [], answer: '6', check: { kind: 'arith', expr: '8-2' } };
    expect(judgeReading(mathQ, '6 和 7')).toMatchObject({ right: false });
    expect(judgeReading(mathQ, '6 and 7')).toMatchObject({ right: false });
    expect(assessReadingAnswer(mathQ, '不要 6')).toMatchObject({ kind: 'confirm', reason: 'negated' });

    const fruitQ = mkFill('Mia likes oranges. What fruit does Mia like? ____', 'orange', [], 'Mia likes oranges');
    expect(assessReadingAnswer(fruitQ, '我觉得是 orange 和 apple')).toMatchObject({ kind: 'confirm', reason: 'ambiguous' });
    expect(assessReadingAnswer(fruitQ, 'apple orange')).toMatchObject({ kind: 'verdict', verdict: { right: false } });
    expect(assessReadingAnswer(fruitQ, 'orange, apple')).toMatchObject({ kind: 'verdict', verdict: { right: false } });

    // D8: contradictory evidence on fullMatch missing-letters stays unresolved
    expect(buildEnglishFillSpec({
      subject: 'english', kind: 'fill', sentence: 'Complete: c _ t', options: [], answer: 'cut', evidence: 'Look at the cat',
    })).toEqual({ kind: 'unresolved' });
  });
});

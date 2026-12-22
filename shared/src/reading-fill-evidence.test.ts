import { describe, expect, it } from 'vitest';
import { assessReadingAnswer, buildEnglishFillSpec, judgeReading, type KeyedReading } from './reading-check';

const fill = (sentence: string, answer: string, accepted: string[] = [], evidence = ''): KeyedReading => {
  const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', sentence, options: [], answer, accepted, evidence });
  return { sentence, options: [], answer: answerSpec.kind === 'english-fill' ? answerSpec.answer : '', answerSpec };
};
const right = (q: KeyedReading, said: string) => {
  expect(assessReadingAnswer(q, said), said).toMatchObject({ kind: 'verdict', verdict: { right: true } });
  expect(judgeReading(q, said), said).toMatchObject({ right: true });
};

describe('F1/F2 validated fill evidence', () => {
  it('keeps the complete two-word dialogue answer distinct from a single auxiliary blank', { meta: { guards: ['R138.1'] } }, () => {
    const two = fill('Write the two missing words. A: Do you like dumplings? B: Yes, ____', 'I do', ['Yes, I do.', 'Do']);
    for (const said of ['I do', 'Yes, I do.', '我觉得是 I do 对吗']) right(two, said);
    expect(judgeReading(two, 'Do')).toMatchObject({ right: false });
    const one = fill('A: Do you like dumplings? B: Yes, I ____', 'do');
    for (const said of ['Do', 'I do', 'Yes, I do.']) right(one, said);
    right(fill('____ you like dumplings? Yes, I ____.', 'do'), 'Do');
    right(fill('Write the missing letter. s o u ____ . Have some more ____, please.', 'p'), 'soup');
    expect(fill('I ___ a ___.', 'I am').answerSpec).toEqual({ kind: 'unresolved' });
  });

  it('validates dialogue subject, auxiliary agreement and printed polarity before trusting the key', { meta: { guards: ['R138.2'] } }, () => {
    for (const [question, ending, answer] of [
      ['Do you like pears?', 'Yes, ____', 'I do'],
      ['Does she like pears?', 'Yes, ____', 'she does'],
      ['Do they like pears?', 'No, ____', "they don't"],
      ['Can you swim?', 'Yes, ____', 'I can'],
      ['Are you happy?', 'Yes, ____', 'I am'],
    ]) right(fill(`${question} ${ending}`, answer!), answer!);
    for (const [sentence, key] of [
      ['Do you like apples? Yes, I ____.', 'does'],
      ['Do you like apples? Yes, ____.', 'I does'],
      ['Do you like apples? Yes, ____.', 'he does'],
      ['Do you like apples? No, I ____.', 'do'],
      ['Does she like apples? Yes, she ____.', 'do'],
    ]) {
      const q = fill(sentence!, key!);
      expect(q.answerSpec, sentence).toEqual({ kind: 'unresolved' });
      expect(assessReadingAnswer(q, 'Do')).toEqual({ kind: 'none' });
      expect(judgeReading(q, 'Do')).toBeNull();
    }
  });

  it('never accepts incomplete sets or scrambled words proposed as model variants', { meta: { guards: ['R138.3'] } }, () => {
    const q = fill('Mia likes fish and corn. What does Mia like? ___', 'fish and corn', ['fish', 'corn', 'corn fish', 'corn and fish']);
    right(q, 'fish and corn');
    right(q, 'corn and fish');
    for (const said of ['fish', 'corn', 'corn fish']) {
      expect(judgeReading(q, said), said).toMatchObject({ right: false });
    }
    expect(judgeReading(q, 'fish and corn and apples')).toMatchObject({ right: false });
  });

  it('rejects a partial answer key for a coordinated passage response', { meta: { guards: ['R138.4'] } }, () => {
    const sentence = 'Mia likes fish and corn. What does Mia like? ____';
    for (const key of ['fish', 'corn']) expect(fill(sentence, key).answerSpec).toEqual({ kind: 'unresolved' });
  });

  it('binds a passage key to the asked person and relation instead of words anywhere on the page', { meta: { guards: ['R138.5'] } }, () => {
    const sentence = 'Mia likes oranges. Leo likes apples. What fruit does Mia like? ____';
    right(fill(sentence, 'orange'), 'oranges');
    for (const evidence of ['', 'Leo likes apples', 'Mia likes apples']) {
      const q = fill(sentence, 'apple', [], evidence);
      expect(q.answerSpec, evidence).toEqual({ kind: 'unresolved' });
      expect(assessReadingAnswer(q, 'Orange')).toEqual({ kind: 'none' });
    }
    expect(fill('Mia likes oranges. Mia dislikes apples. What does Mia like? ____', 'apples').answerSpec).toEqual({ kind: 'unresolved' });
    expect(fill("Mia likes oranges. Leo likes apples. What is Mia's favourite fruit? ____", 'apple').answerSpec).toEqual({ kind: 'unresolved' });
    expect(fill('Mia likes oranges. Mia likes apples. What does Mia like? ____', 'orange').answerSpec).toEqual({ kind: 'unresolved' });
  });

  it('accepts supported short predicate answers without weakening dialogue grammar or word order', { meta: { guards: ['R138.6'] } }, () => {
    const q = fill('Lucy washes her hands before lunch. What does Lucy do before lunch? ____', 'She washes her hands.', ['wash her hands']);
    for (const said of ['She washes her hands.', 'washes her hands', 'wash her hands', '我觉得是 wash her hands']) right(q, said);
    expect(judgeReading(q, 'hands wash her')).toMatchObject({ right: false });
    expect(judgeReading(q, 'hands')).toMatchObject({ right: false });
    const one = fill('Do you like apples? Yes, I ____.', 'do', ['does']);
    expect(judgeReading(one, 'does')).toMatchObject({ right: false });
  });
  it('keeps named-person grounding stable across generated passage orders and wrong keys', { meta: { guards: ['R138.7'] } }, () => {
    const people = ['Mia', 'Leo', 'Amy', 'Lucy'];
    const fruits = ['oranges', 'apples', 'pears', 'bananas'];
    for (let target = 0; target < people.length; target++) {
      for (const reverse of [false, true]) {
        const clauses = people.map((person, i) => `${person} likes ${fruits[i]}.`);
        const sentence = `${(reverse ? [...clauses].reverse() : clauses).join(' ')} What fruit does ${people[target]} like? ____`;
        right(fill(sentence, fruits[target]!), fruits[target]!);
        for (let other = 0; other < fruits.length; other++) {
          if (other === target) continue;
          expect(fill(sentence, fruits[other]!).answerSpec).toEqual({ kind: 'unresolved' });
        }
      }
    }
  });

});

it('F2 rejects negated passage evidence before a model key can create a false miss', { meta: { guards: ['R142.1'] } }, () => {
  for (const source of [
    'Mia likes apples, not oranges.',
    'Mia likes apples but not oranges.',
    'Mia likes neither apples nor oranges.',
    'Mia eats apples without oranges.',
  ]) {
    const relation = source.includes('eats') ? 'eat' : 'like';
    const clause = source.replace(/^Mia (?:likes|eats) /, '').replace(/\.$/, '');
    for (const key of ['oranges', clause]) {
      const q = fill(`${source} What fruit does Mia ${relation}? ____`, key);
      expect(q.answerSpec, source).toEqual({ kind: 'unresolved' });
      expect(assessReadingAnswer(q, 'apples'), source).toEqual({ kind: 'none' });
      expect(judgeReading(q, 'apples'), source).toBeNull();
    }
  }
  right(fill('Mia likes apples. What fruit does Mia like? ____', 'apple'), 'apples');
});

it('F2 requires the complete coordinated predicate before trusting a short-answer key', { meta: { guards: ['R142.2'] } }, () => {
  const sentence = 'Lucy washes her hands and brushes her teeth. What does Lucy do? ____';
  for (const key of ['She washes her hands.', 'brushes her teeth', 'hands']) {
    expect(fill(sentence, key).answerSpec, key).toEqual({ kind: 'unresolved' });
  }
  const q = fill(sentence, 'She washes her hands and brushes her teeth.', ['wash her hands and brush her teeth']);
  right(q, 'washes her hands and brushes her teeth');
  right(q, 'wash her hands and brush her teeth');
  expect(judgeReading(q, 'wash her hands')).not.toMatchObject({ right: true });
});

it('F2 does not trust a word from an adjunct or a fragment of the requested predicate', { meta: { guards: ['R142.3'] } }, () => {
  for (const [sentence, key] of [
    ['Mia likes apples instead of oranges. What fruit does Mia like? ____', 'oranges'],
    ['Mia likes apples at school. What does Mia like? ____', 'school'],
    ['Mia eats apples after oranges. What does Mia eat? ____', 'oranges'],
    ['Lucy washes her hands before dinner. What does Lucy do? ____', 'hands'],
  ]) expect(fill(sentence!, key!).answerSpec, sentence).toEqual({ kind: 'unresolved' });
  right(fill('Mia likes oranges very much. What fruit does Mia like? ____', 'orange'), 'oranges');
  expect(fill('Mia likes apples at school. What does Mia like? ____', 'apple').answerSpec).toEqual({ kind: 'unresolved' });
  right(fill('Lucy washes her hands before dinner. What does Lucy do before dinner? ____', 'washes her hands'), 'wash her hands');
});

it('F2 never drops a coordinated action while resolving a requested time qualifier', { meta: { guards: ['R144.1'] } }, () => {
  const sources = [
    'Lucy washes her hands before dinner and brushes her teeth after dinner.',
    'Lucy washes her hands before dinner and brushes her teeth.',
    'Lucy washes her hands before dinner, then brushes her teeth after dinner.',
  ];
  for (const source of sources) for (const asked of ['What does Lucy do?', 'What does Lucy do after dinner?']) {
    const q = fill(`${source} ${asked} ____`, 'She washes her hands.');
    expect(q.answerSpec, source + asked).toEqual({ kind: 'unresolved' });
    expect(judgeReading(q, 'brush her teeth')).toBeNull();
  }
  right(fill('Lucy washes her hands before dinner. What does Lucy do before dinner? ____', 'She washes her hands.'), 'wash her hands');
  right(fill('Lucy washes her hands and brushes her teeth. What does Lucy do? ____', 'She washes her hands and brushes her teeth.'), 'washes her hands and brushes her teeth');
});

it('F2 preserves required predicate particles and complements instead of truncating at prepositions', { meta: { guards: ['R145.1'] } }, () => {
  for (const [clause, partial, complete] of [
    ['puts on her coat', 'puts', 'put on her coat'],
    ['looks after her sister', 'looks', 'look after her sister'],
    ['looks at the picture', 'looks', 'look at the picture'],
    ['takes part in a game', 'takes part', 'take part in a game'],
  ]) {
    const sentence = `Lucy ${clause}. What does Lucy do? ____`;
    expect(fill(sentence, partial!).answerSpec, sentence).toEqual({ kind: 'unresolved' });
    right(fill(sentence, `She ${clause}.`), complete!);
  }
});

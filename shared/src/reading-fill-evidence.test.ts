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
  it('keeps the complete two-word dialogue answer distinct from a single auxiliary blank', () => {
    const two = fill('Write the two missing words. A: Do you like dumplings? B: Yes, ____', 'I do', ['Yes, I do.', 'Do']);
    for (const said of ['I do', 'Yes, I do.', '我觉得是 I do 对吗']) right(two, said);
    expect(judgeReading(two, 'Do')).toMatchObject({ right: false });
    const one = fill('A: Do you like dumplings? B: Yes, I ____', 'do');
    for (const said of ['Do', 'I do', 'Yes, I do.']) right(one, said);
    right(fill('____ you like dumplings? Yes, I ____.', 'do'), 'Do');
    right(fill('Write the missing letter. s o u ____ . Have some more ____, please.', 'p'), 'soup');
    expect(fill('I ___ a ___.', 'I am').answerSpec).toEqual({ kind: 'unresolved' });
  });

  it('validates dialogue subject, auxiliary agreement and printed polarity before trusting the key', () => {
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

  it('never accepts incomplete sets or scrambled words proposed as model variants', () => {
    const q = fill('Mia likes fish and corn. What does Mia like? ___', 'fish and corn', ['fish', 'corn', 'corn fish', 'corn and fish']);
    right(q, 'fish and corn');
    right(q, 'corn and fish');
    for (const said of ['fish', 'corn', 'corn fish']) {
      expect(judgeReading(q, said), said).toMatchObject({ right: false });
    }
    expect(judgeReading(q, 'fish and corn and apples')).toMatchObject({ right: false });
  });

  it('rejects a partial answer key for a coordinated passage response', () => {
    const sentence = 'Mia likes fish and corn. What does Mia like? ____';
    for (const key of ['fish', 'corn']) expect(fill(sentence, key).answerSpec).toEqual({ kind: 'unresolved' });
  });

  it('binds a passage key to the asked person and relation instead of words anywhere on the page', () => {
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

  it('accepts supported short predicate answers without weakening dialogue grammar or word order', () => {
    const q = fill('Lucy washes her hands before lunch. What does Lucy do before lunch? ____', 'She washes her hands.', ['wash her hands']);
    for (const said of ['She washes her hands.', 'washes her hands', 'wash her hands', '我觉得是 wash her hands']) right(q, said);
    expect(judgeReading(q, 'hands wash her')).toMatchObject({ right: false });
    expect(judgeReading(q, 'hands')).toMatchObject({ right: false });
    const one = fill('Do you like apples? Yes, I ____.', 'do', ['does']);
    expect(judgeReading(one, 'does')).toMatchObject({ right: false });
  });
  it('keeps named-person grounding stable across generated passage orders and wrong keys', () => {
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

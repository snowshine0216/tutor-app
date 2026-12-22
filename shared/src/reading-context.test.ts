import { expect, it } from 'vitest';
import { assessReadingAnswer, buildEnglishFillSpec, judgeReading } from './reading-check';

const fill = (sentence: string, answer: string) => {
  const answerSpec = buildEnglishFillSpec({ subject: 'english', kind: 'fill', options: [], sentence, answer });
  return { sentence, answer: answerSpec.kind === 'english-fill' ? answerSpec.answer : '', options: [], answerSpec };
};
const permutations = (items: string[]): string[][] => items.length === 0 ? [[]]
  : items.flatMap((x, i) => permutations(items.filter((_, j) => j !== i)).map(rest => [x, ...rest]));

it('accepts exactly the complete quoted set across generated permutations and restarts', { meta: { guards: ['R149.1'] } }, () => {
  for (const [speaker, foods] of [['Ben', ['fish', 'rice', 'beans']], ['Alice', ['corn', 'toast', 'ham', 'soup']]] as const) {
    const key = foods.slice(0, -1).join(', ') + ' and ' + foods.at(-1);
    const sentence = `${speaker} says, "I like ${key}." What does ${speaker} like?`;
    const q = fill(sentence, key);
    for (const ordered of permutations([...foods])) {
      const object = ordered.slice(0, -1).join(' ') + ' and ' + ordered.at(-1);
      for (const text of [object, '我觉得是 ' + object.toUpperCase(), speaker + ' likes ' + object]) {
        expect(assessReadingAnswer(q, text), text).toMatchObject({ kind: 'verdict', verdict: { right: true } });
      }
      for (const text of [ordered.slice(1).join(' '), object + ' cake', object + ' ' + ordered[0], 'not ' + object, 'Tim likes ' + object]) {
        expect(assessReadingAnswer(q, text), text).not.toMatchObject({ kind: 'verdict' });
      }
    }
    for (const wrong of [sentence.replace(speaker, 'Tim'), sentence.replace('I like', 'I dislike')]) {
      expect(fill(wrong, key).answerSpec).toEqual({ kind: 'unresolved' });
    }
  }
});

it('uses a count blank and a contextual adjective without turning other possibilities into misses', { meta: { guards: ['R148.3'] } }, () => {
  const q = fill('How many toes do you have? I have ten ____.', 'toes');
  for (const phrase of ['TOES', 'I have ten toes.', '我说 I have ten toes']) {
    expect(assessReadingAnswer(q, phrase)).toMatchObject({ kind: 'verdict', verdict: { right: true } });
  }
  for (const phrase of ['toe', 'I have ten toe', 'I have five toes', 'no toes', 'How many toes do you have?']) {
    expect(assessReadingAnswer(q, phrase)).not.toMatchObject({ kind: 'verdict' });
  }
  const kind = fill('Is Jim mean? No, he is not. He is ____. He shares his books with me.', 'kind');
  expect(assessReadingAnswer(kind, 'thoughtful')).toMatchObject({ kind: 'retry' });
  expect(judgeReading(kind, 'kind')).toMatchObject({ right: true });
});

it('binds the object to the named recipient and giver', { meta: { guards: ['R148.4'] } }, () => {
  const passage = 'Anna is in the park. She falls down. Her arm hurts. Mom puts a plaster on it. What does Mom put on Anna’s arm?';
  expect(assessReadingAnswer(fill(passage, 'plaster'), 'A plaster')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
  for (const part of ['Anna', 'Mom', 'arm']) expect(fill(passage.replace(part, 'Other'), 'plaster').answerSpec).toEqual({ kind: 'unresolved' });
});

it('does not strip an explicit Chinese denial or an extra item from a quoted list', { meta: { guards: ['R152.1'] } }, () => {
  const q = fill('Ben says, "I like chicken, dumplings and corn." What does Ben like?', 'chicken, dumplings and corn');
  for (const text of ['他不喜欢 chicken dumplings corn', '我没有说 chicken dumplings corn',
    'chicken dumplings corn 和面包', 'chicken dumplings corn 是错的']) {
    expect(assessReadingAnswer(q, text), text).not.toMatchObject({ kind: 'verdict' });
  }
  expect(assessReadingAnswer(q, '我觉得是 chicken dumplings 和 corn 对吗？')).toMatchObject({ kind: 'verdict', verdict: { right: true } });
});

it('withholds credit for denied or competing bilingual contextual replies', { meta: { guards: ['R153.1'] } }, () => {
  const q = fill('How many fingers do you have? I have ten ____.', 'fingers');
  for (const text of ['我没有 fingers', '我没有十根 I have ten fingers', '我不觉得是 fingers', 'fingers 或者 脚趾', 'fingers 是错的']) {
    expect(assessReadingAnswer(q, text), text).not.toMatchObject({ kind: 'verdict' });
    expect(judgeReading(q, text), text).toBeNull();
  }
  expect(assessReadingAnswer(q, '没错，是 fingers')).toMatchObject({ verdict: { right: true } });
  expect(assessReadingAnswer(q, '我觉得是 fingers 对不对？')).toMatchObject({ verdict: { right: true } });
});

it('asks for clarification when a second guess surrounds a contextual answer', { meta: { guards: ['R155.1'] } }, () => {
  const q = fill('How many fingers do you have? I have ten ____.', 'fingers');
  for (const text of ['fingers 或是脚趾', '也许是 fingers，也许是脚趾', '脚趾或 fingers', 'fingers 跟脚趾',
    'I have ten fingers 或是脚趾', '也许是脚趾，也许是 I have ten fingers']) {
    expect(assessReadingAnswer(q, text), text).toMatchObject({ kind: 'retry' });
    expect(judgeReading(q, text), text).toBeNull();
  }
});

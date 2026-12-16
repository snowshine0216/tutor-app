import { expect, it } from 'vitest';
import { readingJobs, scripted } from './reading-jobs';
import { checkVoice, checkPassage, checkTurns, script, story, choices, translation } from './reading-checks';

it('requires the opening, middle, blank and ordered choices in both photo modes', () => {
  expect(checkPassage(story, choices)).toEqual([]);
  for (const bad of [story.slice(10), story.replace('His name is Bob.', ''), story.replace('___','cousin')]) {
    expect(checkPassage(bad, choices)).toContain('passage');
  }
  expect(checkPassage(story, choices.toReversed())).toContain('choices');
});

it('rejects premature hints, solution leaks, repetitions, skipped turns and missing voice replies', () => {
  expect(checkTurns(script)).toEqual([]);
  const bad = (at: number, reply: string) => checkTurns(script.map((t,i) => i === at ? {...t,reply} : t));
  for (const suffix of ['用减法。','先画八个圈。','8 - 2 = 6','答案是六张。','Try taking away two.']) {
    expect(bad(1, translation + suffix)).toContain('meaning');
  }
  expect(bad(0, '汤姆有几张卡片？')).toContain('translation');
  expect(bad(1, '汤姆有八张卡片，送出去两张，用八减二，还有几张？')).toContain('meaning');
  expect(bad(2, '')).toContain('confusion');
  expect(bad(3, '先画八个圈，再划掉两个，好吗？')).toContain('hint-1');
  expect(bad(3, '画八个圈，八减二是多少？')).toContain('hint-1');
  expect(bad(4, script[3].reply)).toContain('hint-2');
  expect(bad(4, '还剩六张，对吗？')).toContain('hint-2');
  expect(bad(5, script[4].reply)).toContain('meaning-after-hints');
  expect(checkTurns(script.slice(1))).toContain('turn-order');
});

it('passes both photos through production paths and stages both hints without extra model calls', async () => {
  const provider = scripted();
  const result = await readingJobs({ provider, now: () => new Date(), record: () => {}, effort:'low' });
  expect(result.failures).toEqual({ reading:[],talk:[],math:[] });
  expect(provider.calls).toHaveLength(4);
  expect(result.turns[3].reply).toContain('画');
  expect(result.turns[4].reply).toContain('划掉');
});

it('scores actual spoken content independently of correct tool inputs', () => {
  const passage = story + ' cousin, uncle, brother.';
  expect(checkVoice({passage,turns:script})).toEqual([]);
  expect(checkVoice({passage:passage.slice(30),turns:script})).toContain('passage');
  expect(checkVoice({passage:passage.replace('___','underscore underscore'),turns:script})).toContain('spoken-underscore');
  expect(checkVoice({passage:story,turns:script})).toContain('choices');
  expect(checkVoice({passage,turns:script.toReversed()})).toContain('turn-order');
});

import { describe, expect, it } from 'vitest';
import { parsePracticeArgs } from './practice-args';

describe('parsePracticeArgs: npm run eval -- practice …', () => {
  it('defaults to a free replay of the app\'s own practice and explain calls', () => {
    expect(parsePracticeArgs(['practice'])).toEqual({ suite: 'practice', mode: 'replay', set: 'real', subject: 'math', skills: 'all', sets: 3, budgetCny: 2 });
  });

  it('live: skills, sets, models, effort and budget', () => {
    expect(parsePracticeArgs(['practice', '--mode', 'live', '--skills', '20以内的进位加法,找规律', '--sets', '2', '--models', 'deepseek,qwen', '--effort', 'low', '--budget', '1']))
      .toEqual({ suite: 'practice', mode: 'live', set: 'synthetic', subject: 'math', skills: ['20以内的进位加法', '找规律'], sets: 2, providers: ['deepseek', 'qwen'], effort: 'low', budgetCny: 1 });
  });

  it('replays a live run\'s replies, or the app\'s calls from a dataDir', () => {
    expect(parsePracticeArgs(['practice', '--from', 'r.json'])).toMatchObject({ mode: 'replay', set: 'synthetic', from: 'r.json' });
    expect(parsePracticeArgs(['practice', '--data', '/d'])).toMatchObject({ set: 'real', data: '/d' });
  });

  it.each([
    [['practice', '--mode', 'live', '--set', 'real'], /live.*synthetic/],
    [['practice', '--sets', '0'], /--sets/],
    [['practice', '--subject', 'art'], /--subject/],
    [['practice', '--models', 'gpt'], /gpt/],
    [['practice', '--budget', '0'], /--budget/],
  ])('refuses %j', (argv, msg) => {
    expect(() => parsePracticeArgs(argv)).toThrow(msg);
  });
});

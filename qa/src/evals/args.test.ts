import { describe, expect, it } from 'vitest';
import { parseEvalArgs } from './args';

describe('parseEvalArgs: npm run eval -- grading …', () => {
  it('defaults to a free replay of the synthetic set', () => {
    expect(parseEvalArgs(['grading'])).toEqual({ suite: 'grading', mode: 'replay', set: 'synthetic', repeats: 1, budgetCny: 5 });
  });

  it('reads the spec\'s live command', () => {
    const a = parseEvalArgs(['grading', '--mode', 'live', '--models', 'qwen,deepseek', '--effort', 'low', '--repeats', '3', '--budget', '2', '--set', 'real', '--data', '/d']);
    expect(a).toEqual({ suite: 'grading', mode: 'live', providers: ['qwen', 'deepseek'], effort: 'low', repeats: 3, budgetCny: 2, set: 'real', data: '/d' });
  });

  it('takes recorded replies to replay', () => {
    expect(parseEvalArgs(['grading', '--from', 'qa/runs/x/replies.json']).from).toBe('qa/runs/x/replies.json');
  });

  it.each([
    [['practice'], /T53/],
    [['grading', '--mode', 'cheap'], /--mode/],
    [['grading', '--models', 'qwen,gpt'], /gpt/],
    [['grading', '--effort', 'max'], /--effort/],
    [['grading', '--repeats', '0'], /--repeats/],
    [['grading', '--budget', '-1'], /--budget/],
    [['grading', '--set', 'mine'], /--set/],
    [['grading', '--bogus'], /bogus/],
  ])('refuses %j', (argv, msg) => expect(() => parseEvalArgs(argv)).toThrow(msg));
});

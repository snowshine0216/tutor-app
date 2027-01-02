// F08: one explain request: saved link first, one pick for the rest, keyword search when the pick gives nothing.
import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '@tutor/shared';
import type { Picker } from '../brain/pick';
import { explainContext } from './note-prompt';
import { chooseForItems } from './notes';
import { listsChoices } from './printed-choices';
import { expectLinearGrowth } from '../../../shared/src/test-growth';

const entry = (id: number, topic: string, subject: Entry['subject'] = 'math'): Entry =>
  ({ id, subject, topic, note: `${topic}的备注`, pitfalls: '', state: 'learned', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '', updated: 0 });
const entries = [entry(1, '凑十法'), entry(2, '破十法'), entry(3, '认识钟表'), entry(4, '量词', 'chinese')];
const word = { question: '9 条鱼和 6 条鱼，一共几条？' };
const sum = { question: '8 + 5 =' };
const picking = (answers: (number[] | undefined)[] | undefined) => vi.fn<Picker>(async () => answers);
const ids = (chosen: Awaited<ReturnType<typeof chooseForItems>>) => chosen.map((c) => [c.via, c.notes.map((n) => n.id)]);

describe('chooseForItems', () => {
  it('asks for the unlinked items only, offering this subject’s ids, titles and bodies', async () => {
    const pick = picking([[1], [2]]);
    const chosen = await chooseForItems(entries, 'math', [{ ...sum, knowledgeId: 3 }, word, { ...sum, skill: 's' }], pick);
    const offered = ['凑十法', '破十法', '认识钟表'].map((title, k) => ({ id: k + 1, title, body: `${title}的备注` }));
    expect(pick.mock.calls).toEqual([['math', offered,
      [{ question: word.question }, { question: sum.question, skill: 's' }]]]);
    expect(ids(chosen)).toEqual([['link', [3]], ['pick', [1]], ['pick', [2]]]);
  });
  it('respects none and does not fall back to the search', async () => {
    expect(ids(await chooseForItems(entries, 'math', [sum], picking([[]])))).toEqual([['none', []]]);
  });
  it('falls back to the keyword search for the items the pick did not answer', async () => {
    expect(ids(await chooseForItems(entries, 'math', [sum, sum], picking([undefined, []])))).toEqual([['search', [1]], ['none', []]]);
    expect(ids(await chooseForItems(entries, 'math', [sum, word], picking(undefined)))).toEqual([['search', [1]], ['none', []]]);
  });
  it('does not call when the subject has no notes or every item is linked', async () => {
    const pick = picking([]);
    await chooseForItems(entries, 'english', [sum], pick);
    await chooseForItems(entries, 'math', [{ ...sum, knowledgeId: 1 }, { ...word, knowledgeId: 2 }], pick);
    expect(pick).not.toHaveBeenCalled();
  });
  it('keeps picked notes marked possible in the explain prompt', async () => {
    const text = explainContext(await chooseForItems(entries, 'math', [word], picking([[1]])));
    expect(JSON.parse(text.split('\n').at(-1)!).items).toEqual([{ i: 0, records: ['K1'], possible: true }]);
  });
  it('looks for printed choices without stalling, whatever the question and choices are', { meta: { guards: ['R244.1'] }, timeout: 30_000 }, async () => {
    const hard: [string, string[]][] = [
      ['_'.repeat(300), ['_', '_', '_', 'z']], ['_'.repeat(20_000), ['_', 'z']],
      ['.'.repeat(400), ['', '', '', 'z']], ['A.'.repeat(21), [...Array<string>(9).fill('A'), 'z']],
      ['○'.repeat(400), ['○', '○○', '○○○', '△']],
    ];
    await chooseForItems(entries, 'math', hard.map(([question, options]) => ({ question, options })), picking([]));
    const shapes: [string, (n: number) => string, string[], number, number][] = [
      ['underscore-4', (n) => '_'.repeat(n), ['_', '_', '_', 'z'], 250, 1000],
      ['underscore-2', (n) => '_'.repeat(n), ['_', 'z'], 250, 1000],
      ['dots-4', (n) => '.'.repeat(n), ['', '', '', 'z'], 250, 1000],
      ['A-dot-10', (n) => 'A.'.repeat(n), [...Array<string>(9).fill('A'), 'z'], 100, 400],
      ['circle-4', (n) => '○'.repeat(n), ['○', '○○', '○○○', '△'], 250, 1000],
    ];
    for (const [name, make, choices, start, maxN] of shapes) {
      const result = expectLinearGrowth((n) => { listsChoices(make(n), choices); }, { start, maxN, label: `listsChoices(${name})` });
      expect(result.ratio, name).toBeLessThanOrEqual(9);
    }
  });
});

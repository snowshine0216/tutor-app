// Test helpers of the note-pick eval (F08): a small made-up set, one private case and the live run's fake edges.
import { vi } from 'vitest';
import { fakeProvider } from '../../../backend/src/brain/fake';
import type { BrainProvider } from '../../../backend/src/brain/types';
import { setSchema, type CaseSet } from './retrieval';
import { parseRetrievalArgs } from './retrieval-args';
import type { LiveEdges } from './retrieval-live';

export const notes: CaseSet['notes'] = [
  { id: 'M1', subject: 'math', topic: '凑十法', note: '先凑成十' },
  { id: 'M2', subject: 'math', topic: '破十法', note: '先用十减' },
  { id: 'C1', subject: 'chinese', topic: '量词', note: '一只鸟' },
];
export const one = (id: number, question: string, right: string[], subject: 'math' | 'chinese' | 'english' = 'math') =>
  ({ id, subject, question, right });
export const made = { name: 'made-up' as const, set: setSchema.parse({ notes, cases: [
  one(1, '鱼和虾一共几条', ['M1']), one(2, '还剩几个', ['M2']), one(3, '图里有几个角', []), one(4, '一（ ）鸟', ['C1'], 'chinese'),
  one(5, 'a or an', [], 'english'),
] }) };
export const hidden = { name: 'private' as const, set: setSchema.parse({ notes, cases: [one(9, '秘密题目', ['M1'])] }) };

export const reply = (...rows: number[][]) => JSON.stringify({ items: rows.map((n, i) => ({ i, notes: n })) });
export const args = (...more: string[]) => parseRetrievalArgs(['retrieval', '--mode', 'live', '--budget', '5', ...more]);
export const edges = (provider: BrainProvider, env: LiveEdges['env'] = { ALLOW_SPEND: '1' }) => {
  const log: string[] = [];
  const open = vi.fn(() => provider);
  return { log, open, edges: { env, envFileText: '', provider: open, log: (l: string) => { log.push(l); }, now: () => new Date('2026-12-22T12:00:00Z') } };
};
export const good = () => fakeProvider([reply([1]), reply([2]), reply([]), reply([3])]); // cases 1–4 asked one at a time

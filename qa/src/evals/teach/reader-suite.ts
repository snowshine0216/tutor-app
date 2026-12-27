import { startTalk, stepTalk, unclearReplyQuestion } from '@tutor/shared';
import { readAnswer } from '../../../../backend/src/teach/reader';
import { readerPrompt } from '../../../../backend/src/teach/prompts';
import type { BrainProvider, Effort } from '../../../../backend/src/brain/types';
import { readerCases, readerItem, readerPlan } from './reader-cases';

export type ReaderOutcome = { reply: string; right: boolean; called: boolean; said: string | null; counted: boolean; prompt: string | null };

export const gradeReader = async (read: (question: string, reply: string) => Promise<string | null>): Promise<ReaderOutcome[]> => {
  const state = startTalk(readerItem, readerPlan).state;
  return readerCases.reduce<Promise<ReaderOutcome[]>>(async (prior, { reply, right }) => {
    const rows = await prior;
    const question = unclearReplyQuestion(state, reply);
    const said = question ? await read(question, reply) : null;
    const result = stepTalk(state, { type: 'child', text: reply }, said);
    return [...rows, { reply, right, called: question !== null, said,
      counted: result.state.stepIndex > 0, prompt: question ? readerPrompt(question, reply) : null }];
  }, Promise.resolve([]));
};

export const recordReader = (provider: BrainProvider, effort: Effort) =>
  gradeReader((question, reply) => readAnswer({ provider, effort, record: () => {}, now: () => new Date() }, question, reply));

export const fakeReader = (reply: string): string | null =>
  readerCases.find((entry) => entry.reply === reply)?.said ?? reply.match(/⟦([^⟦⟧]+)⟧/)?.[1] ?? null;

export const readerTotals = (rows: readonly ReaderOutcome[]) => ({
  right: rows.filter((row) => row.right && row.counted).length,
  wrong: rows.filter((row) => !row.right && row.counted).length,
  ruleRead: rows.filter((row) => row.right && !row.called).length,
});

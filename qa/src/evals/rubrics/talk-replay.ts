// Replay the committed teaching recording through the current talk rules. No model is called.
import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { buildTalks, loadTeachCases } from '../teach/cases';
import { replayTeachTalk, type TeachRecordedTalk } from '../teach/runner';
import type { TalkTranscript } from '../teach/types';
import type { TalkView } from './talk-examples';

const viewOf = (talk: TalkTranscript, slot: number): TalkView => ({
  caseId: talk.caseId, slot, question: talk.item.question, student: talk.item.studentAnswer,
  correct: talk.item.correctAnswer, planned: talk.plan.steps.length > 0, noteFits: talk.plan.noteFits,
  ...(talk.item.note ? { note: { topic: talk.item.note.topic, state: talk.item.note.state, note: talk.item.note.note } } : {}),
  turns: talk.turns.map((turn) => turn.role === 'tutor'
    ? { role: 'tutor' as const, text: turn.text }
    : { role: 'child' as const, text: turn.text, event: turn.event }),
});

const slotOf = (ids: readonly string[], caseId: string, at: number) =>
  ids.slice(0, at + 1).filter((id) => id === caseId).length;

const replayOne = async (spec: ReturnType<typeof buildTalks>[number], rec: TeachRecordedTalk | undefined, slot: number) => {
  if (!rec) throw new Error(`Missing recorded talk: ${spec.id}`);
  const talk = await replayTeachTalk(spec, rec, () => new Date(0));
  if ('error' in talk) throw new Error(talk.error);
  return viewOf(talk.transcript, slot);
};

export const replayTalks = async (teachDir: string): Promise<{ file: string; talks: TalkView[] }> => {
  const specs = buildTalks(loadTeachCases(join(teachDir, 'cases.json')));
  const path = join(teachDir, 'replies.json');
  const saved = JSON.parse(readFileSync(path, 'utf8')) as { talks: TeachRecordedTalk[] };
  const recorded = new Map(saved.talks.map((talk) => [talk.id, talk]));
  const ids = specs.map((spec) => spec.caseId);
  const talks = await specs.reduce<Promise<TalkView[]>>(async (prior, spec, k) =>
    [...await prior, await replayOne(spec, recorded.get(spec.id), slotOf(ids, spec.caseId, k))], Promise.resolve([]));
  return { file: basename(path), talks };
};

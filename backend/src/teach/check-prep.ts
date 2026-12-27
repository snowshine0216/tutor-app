import { mathSubject } from '../brain/math-reading';
import { explainItems, type Explanation } from '../brain/explain';
import { notePicker } from '../brain/pick';
import type { BrainDeps } from '../brain/call';
import { explainContext } from '../memory/note-prompt';
import { listKnowledge } from '../memory/knowledge';
import { findNoteForItem } from './find';
import { createPlan } from './planner';
import type { ServerDeps } from '../figures/feature';
import type { GradedItem, Subject, TeachItem, TeachKind, TeachPlan } from '@tutor/shared';

export type Prepared =
  | { kind: 'ready'; item: TeachItem; plan: TeachPlan; brain: BrainDeps }
  | { kind: 'written'; answer: string; explanation: Explanation; failed?: true };

const teachKind = (subject: Subject, it: GradedItem): TeachKind => {
  const kind = mathSubject(subject, [it]);
  if (kind !== 'math') return kind;
  return /[a-z]{2,}/i.test(it.question) ? 'math_en' : 'math_zh';
};

const written = async (brain: BrainDeps, subject: Subject, worksheetId: string, it: GradedItem, context: string, hasNote: boolean): Promise<Prepared> => {
  const { question, student_answer: student, correct_answer: answer, part, explain_zh, explain_en, hint_zh, hint_en } = it;
  if (!hasNote && (explain_zh || explain_en)) return { kind: 'written', answer, explanation: { explain_zh, explain_en, hint_zh, hint_en } };
  const [explanation] = await explainItems(brain, { subject, worksheetId, items: [{ question, student, correct: answer, part }], context }).catch(() => [{ explain_zh, explain_en, hint_zh, hint_en }]);
  return { kind: 'written', answer, explanation: explanation ?? {} };
};

export const prepareCheckItem = async (deps: ServerDeps, getBrain: () => BrainDeps, subject: Subject, worksheetId: string, it: GradedItem): Promise<Prepared> => {
  try {
    const brain = getBrain();
    const kind = teachKind(subject, it);
    const noteSubject = kind === 'math_en' || kind === 'math_zh' ? 'math' : subject;
    const entries = () => listKnowledge(deps.db);
    const found = await findNoteForItem({ entries, pick: notePicker(brain, worksheetId) }, noteSubject, it);
    const item = { id: worksheetId, kind, question: it.question, studentAnswer: it.student_answer,
      correctAnswer: it.correct_answer, acceptedAnswers: it.accepted_answers, options: it.options, check: it.check, note: found.note ?? undefined };
    const result = item.correctAnswer ? await createPlan(brain, item) : null;
    if (result?.ok) return { kind: 'ready', item, plan: result.plan, brain };
    const notes = found.note ? entries().filter(e => e.id === found.note?.id) : [];
    return await written(brain, subject, worksheetId, it, explainContext([{ via: found.via, notes }], brain.profile?.pack), Boolean(notes.length));
  } catch {
    return { kind: 'written', answer: it.correct_answer, explanation: {}, failed: true };
  }
};

// Two planning jobs at a time across sheets on this server.
export const checkQueue = () => {
  const lanes = [Promise.resolve(), Promise.resolve()];
  let next = 0;
  return (work: () => Promise<void>) => {
    const lane = next;
    next = (next + 1) % lanes.length;
    lanes[lane] = lanes[lane].then(work).catch(() => {});
  };
};

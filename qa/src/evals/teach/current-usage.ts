import { plannerPrompt, readerPrompt, speakerPrompt } from '../../../../backend/src/teach/prompts';
import { resolveProfile, startTalk, unclearReplyQuestion, type TeachItem } from '@tutor/shared';
import { recordedHintChecks } from './dry-hints';
import { readerCases, readerItem, readerPlan } from './reader-cases';
import { readerChildIds } from './scripted-child';
import { READER_MAX_TOKENS } from '../../../../backend/src/teach/reader';
import type { LoadedTeachCases, TeachTalkSpec } from './types';

// Approximate only: the exact provider tokenizer is not available in the offline suite.
const tokens = (text: string): number => Math.ceil([...text].reduce((sum, ch) =>
  sum + (/\p{Script=Han}/u.test(ch) ? 1.15 : /[\p{Letter}\p{Number}\s]/u.test(ch) ? 0.35 : 0.75), 0));

const fixtureItem = (loaded: LoadedTeachCases, item: TeachItem): TeachItem => {
  const spec = loaded.cases.find((entry) => entry.id === item.id);
  const note = loaded.notes.find(({ id }) => id === spec?.expectedNoteId);
  return note ? { ...item, note } : item;
};

const countSpeakerCalls = ({ child }: TeachTalkSpec): number =>
  Number(child === 'stuck_one_step' || child === 'interrupts_why');

const sampleStep = { question: '先看题上的线索，你会怎么做？', hint: '看看这个词，你觉得是哪一个？' };

const speakerInputEstimate = (spec: TeachTalkSpec, item: TeachItem): number => tokens(speakerPrompt({
  kind: item.kind, question: item.question, currentStep: sampleStep, childText: '老师，我觉得是这样。',
  reason: 'miss_twice', language: spec.kind === 'english' ? 'en' : 'zh', returnQuestion: sampleStep.hint,
  note: item.note,
}));

const projectedReaderPrompts = (talks: readonly TeachTalkSpec[]) => {
  const state = startTalk(readerItem, readerPlan).state;
  return [...readerCases.flatMap(({ reply }) => {
    const question = unclearReplyQuestion(state, reply);
    return question ? [readerPrompt(question, reply)] : [];
  }), ...talks.filter(({ id }) => readerChildIds.includes(id)).map(() =>
    readerPrompt(sampleStep.question, '我写在小纸条上了，⟦答案⟧'))];
};

export const projectedTeachUsage = (loaded: LoadedTeachCases, talks: readonly TeachTalkSpec[]) => {
  const items = loaded.items.map((item) => fixtureItem(loaded, item));
  const plannerInput = items.reduce((sum, item) => sum + tokens(plannerPrompt(item, [], resolveProfile())), 0);
  const hints = items.flatMap(({ id }) => recordedHintChecks[id] ?? []);
  const hintOutput = hints.reduce((sum, hintCheck) => sum + tokens(JSON.stringify({ hintCheck, clue: '看看题上的线索。', clueZh: '看看题上的线索。' })), 0);
  const speakerCalls = talks.reduce((sum, spec) => sum + countSpeakerCalls(spec), 0);
  const speakerInput = talks.reduce((sum, spec) =>
    sum + countSpeakerCalls(spec) * speakerInputEstimate(spec, fixtureItem(loaded, spec.item)), 0);
  const readerPrompts = projectedReaderPrompts(talks);
  // Recording 1 averaged nine retries per fourteen cases. Include the prompt again and a retry problem message.
  const retryRatio = 9 / 14;
  return { plannerInput: Math.ceil(plannerInput * (1 + retryRatio) + items.length * retryRatio * 120),
    hintOutput: Math.ceil(hintOutput * (1 + retryRatio)), speakerInput, speakerCalls, readerCalls: readerPrompts.length,
    readerInput: readerPrompts.reduce((sum, prompt) => sum + tokens(prompt), 0), readerOutput: READER_MAX_TOKENS * readerPrompts.length };
};

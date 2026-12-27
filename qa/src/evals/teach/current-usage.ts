import { plannerPrompt, speakerPrompt } from '../../../../backend/src/teach/prompts';
import { resolveProfile, type TeachItem, type TeachStep } from '@tutor/shared';
import { recordedHintChecks } from './dry-hints';
import type { LoadedTeachCases, TeachTalkSpec } from './types';

// Approximate only: the exact provider tokenizer is not available in the offline suite.
const tokens = (text: string): number => Math.ceil([...text].reduce((sum, ch) =>
  sum + (/\p{Script=Han}/u.test(ch) ? 1.15 : /[\p{Letter}\p{Number}\s]/u.test(ch) ? 0.35 : 0.75), 0));

const fixtureItem = (loaded: LoadedTeachCases, item: TeachItem): TeachItem => {
  const spec = loaded.cases.find((entry) => entry.id === item.id);
  const note = loaded.notes.find(({ id }) => id === spec?.expectedNoteId);
  return note ? { ...item, note } : item;
};

const countSpeakerCalls = ({ child }: TeachTalkSpec): number => {
  if (child === 'stuck_one_step') return 2;
  return Number(child === 'wrong_once' || child === 'interrupts_why' || child === 'off_topic');
};

const sampleStep: TeachStep = {
  goal: '观察当前这一步的关键词和数字', question: '先看题上的线索，你会怎么做？', hint: '看看这个词，你觉得是哪一个？',
  together: '我们根据题上的线索做了这一步。', check: { kind: 'accepted', accepted: ['线索'] },
};

const speakerInputEstimate = (spec: TeachTalkSpec, item: TeachItem): number => tokens(speakerPrompt({
  kind: item.kind, question: item.question, currentStep: sampleStep, childText: '老师，我觉得是这样。',
  reason: 'miss_twice', language: spec.kind === 'english' ? 'en' : 'zh', returnQuestion: sampleStep.hint,
  isLastStep: false, whyWrong: '看看她没有注意到的线索。', note: item.note,
}));

export const projectedTeachUsage = (loaded: LoadedTeachCases, talks: readonly TeachTalkSpec[]) => {
  const items = loaded.items.map((item) => fixtureItem(loaded, item));
  const plannerInput = items.reduce((sum, item) => sum + tokens(plannerPrompt(item, [], resolveProfile())), 0);
  const hints = items.flatMap(({ id }) => recordedHintChecks[id] ?? []);
  const hintOutput = hints.reduce((sum, hintCheck) => sum + tokens(JSON.stringify({ hintCheck })), 0);
  const speakerCalls = talks.reduce((sum, spec) => sum + countSpeakerCalls(spec), 0);
  const speakerInput = talks.reduce((sum, spec) =>
    sum + countSpeakerCalls(spec) * speakerInputEstimate(spec, fixtureItem(loaded, spec.item)), 0);
  // Recording 1 averaged nine retries per fourteen cases. Include the prompt again and a retry problem message.
  const retryRatio = 9 / 14;
  return { plannerInput: Math.ceil(plannerInput * (1 + retryRatio) + items.length * retryRatio * 120),
    hintOutput: Math.ceil(hintOutput * (1 + retryRatio)), speakerInput, speakerCalls };
};

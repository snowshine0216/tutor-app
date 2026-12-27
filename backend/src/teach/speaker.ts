// Speaker I/O: prefers the plan's own words; calls the model for questions, wrong reasons, off-topic chat, and second misses.
// Every spoken line is checked by code before it goes out; violations fall back to a safe line built from the plan.
import { z } from 'zod';
import { ALLOW_LAST_STEP_ANSWER, checkSpokenLine, mentionsWorksheetKey, modelDataIsSafe, norm, numberReply, type ResolvedProfile, type NoteState, type SayReason, type TalkLanguage, type TeachItem, type TeachNote, type TeachStep } from '@tutor/shared';
import { callOnce, type BrainDeps } from '../brain/call';
import { beforeSpeechDeadline } from './abort';
import { speakerPrompt } from './prompts';

type SpeakTurnInput = {
  source: 'plan' | 'model';
  planText: string;
  item: TeachItem;
  currentStep: TeachStep;
  childText: string;
  reason: SayReason;
  language: TalkLanguage;
  returnQuestion: string;
  note?: TeachNote;
  isLookedUpReference?: boolean;
  whyWrong?: string;
  isLastStep: boolean;
  answerRevealed: boolean;
  noteState: NoteState | 'none';
  understandingDone: boolean;
  signal?: AbortSignal;
  timeLeftMs?: number;
};

type SpeakResult = { text: string; usedFallback: boolean; problems: string[] };

const sameAsSheetAnswer = (childText: string, item: TeachItem): boolean => {
  const sheet = item.studentAnswer.trim();
  if (!sheet || !childText.trim()) return false;
  if (norm(childText) === norm(sheet)) return true;
  if (item.kind === 'math_zh' || item.kind === 'math_en') {
    const a = numberReply(childText), b = numberReply(sheet);
    return a !== null && b !== null && a === b;
  }
  return false;
};

const safeFallback = (input: SpeakTurnInput): string => {
  if (input.reason === 'miss_twice' && input.planText.trim()) return input.planText;
  const q = input.returnQuestion || input.currentStep.question;
  if (input.reason === 'question') return input.language === 'en' ? `Good question! ${q}` : `好问题。${q}`;
  if (input.reason === 'off_topic') return input.language === 'en' ? `Fun thought! ${q}` : `先聊回来吧。${q}`;
  return input.language === 'en' ? `Let's try again. ${q}` : `我们再看一看。${q}`;
};

const modelReason = (reason: SayReason): 'question' | 'wrong' | 'off_topic' | 'miss_twice' => {
  if (reason === 'question' || reason === 'off_topic' || reason === 'miss_twice') return reason;
  return 'wrong';
};

const buildPrompt = (input: SpeakTurnInput, profile?: ResolvedProfile) => {
  const { goal } = input.currentStep;
  const allowAnswer = input.answerRevealed || (input.isLastStep && ALLOW_LAST_STEP_ANSWER);
  const data = { item: input.item, noteState: input.noteState, currentStep: input.currentStep,
    learnedTopic: input.item.note?.topic, childText: input.childText };
  const currentStep = modelDataIsSafe(goal, data, allowAnswer) ? input.currentStep : { ...input.currentStep, goal: '' };
  const whyWrong = input.whyWrong && sameAsSheetAnswer(input.childText, input.item)
    && !mentionsWorksheetKey(input.whyWrong, input.item) && modelDataIsSafe(input.whyWrong, data, false)
    ? input.whyWrong : undefined;
  return speakerPrompt({
    kind: input.item.kind, question: input.item.question, currentStep, childText: input.childText,
    reason: modelReason(input.reason), language: input.language, returnQuestion: input.returnQuestion,
    note: input.note, isLookedUpReference: input.isLookedUpReference, whyWrong, isLastStep: input.isLastStep,
  }, profile);
};

const spokenReply = z.object({ say: z.string().trim() }).strict();

const parseReply = (raw: string): string => {
  if (!raw.trim()) throw new Error('blank reply');
  const parsed = spokenReply.safeParse(parseJson(raw));
  if (!parsed.success) throw new Error('unreadable JSON');
  if (!parsed.data.say) throw new Error('blank reply');
  return parsed.data.say;
};

const parseJson = (raw: string): unknown => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  try {
    return JSON.parse(fenced ? fenced[1]! : trimmed);
  } catch {
    throw new Error('unreadable JSON');
  }
};

const validateReply = (raw: string, input: SpeakTurnInput): SpeakResult => {
  const problems = checkSpokenLine(raw, {
    item: input.item, language: input.language, isLastStep: input.isLastStep, answerRevealed: input.answerRevealed,
    noteState: input.noteState, learnedTopic: input.item.note?.topic, currentStep: input.currentStep, childText: input.childText, understandingDone: input.understandingDone,
  });
  return problems.length ? { text: safeFallback(input), usedFallback: true, problems } : { text: raw, usedFallback: false, problems: [] };
};

export const speakTurn = async (d: BrainDeps, input: SpeakTurnInput): Promise<SpeakResult> => {
  if (input.source === 'plan') return { text: input.planText, usedFallback: false, problems: [] };
  try {
    const raw = await beforeSpeechDeadline(input.signal, (signal) =>
      callOnce(d, { prompt: buildPrompt(input, d.profile), signal }, { purpose: 'teach-speak', ref: input.item.id }, parseReply), null, input.timeLeftMs);
    return raw === null
      ? { text: safeFallback(input), usedFallback: true, problems: ['speaker exceeded the 10 second limit or was cancelled'] }
      : validateReply(raw, input);
  } catch (e) {
    return { text: safeFallback(input), usedFallback: true, problems: [(e as Error).message] };
  }
};

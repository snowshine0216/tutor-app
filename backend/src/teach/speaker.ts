import { z } from 'zod';
import { beforeQuestion, leaksFinalAnswer, noteTitleGivesAnswer, statementProblems, statementRoom, stepHint, stepQuestion,
  type NoteState, type SayReason, type TalkLanguage, type TeachItem, type TeachNote, type TeachStep } from '@tutor/shared';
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
  noteState: NoteState | 'none';
  understandingDone: boolean;
  signal?: AbortSignal;
  timeLeftMs?: number;
  sessionRef?: string;
};

export type ModelSpeech = { sentence: string | null; question: string; raw?: string };
type SpeakResult = { text: string; usedFallback: boolean; problems: string[]; modelSpeech?: ModelSpeech };

const spokenReply = z.object({ say: z.string().trim() }).strict();

export const strictJson = (raw: string): unknown => {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^\x60\x60\x60(?:json)?\s*([\s\S]*?)\s*\x60\x60\x60$/i);
  try { return JSON.parse(fenced ? fenced[1]! : trimmed); }
  catch { return null; }
};

const safeNote = (input: SpeakTurnInput): TeachNote | undefined => {
  const { item, note } = input;
  if (!note || noteTitleGivesAnswer({ ...item, note })) return undefined;
  return [note.note, note.pitfalls ?? ''].some((text) => leaksFinalAnswer(text, item)) ? undefined : note;
};

const fallback = (input: SpeakTurnInput, problem: string[], modelSpeech: ModelSpeech): SpeakResult =>
  ({ text: input.planText, usedFallback: true, problems: problem, modelSpeech });

const validateReply = (raw: string, input: SpeakTurnInput): SpeakResult => {
  const parsed = spokenReply.safeParse(strictJson(raw));
  const question = input.returnQuestion;
  const sentence = parsed.success ? parsed.data.say : null;
  const speech = { raw, question, sentence };
  if (!raw.trim() || sentence === '') return fallback(input, ['blank reply'], speech);
  if (sentence === null) return fallback(input, ['unreadable JSON'], speech);
  const text = beforeQuestion(sentence, question, input.language);
  const problems = statementProblems(sentence, { ...input, numberSources: localizedStep(input) }, statementRoom(question, input.language));
  if (text.length > 90) return fallback(input, [...problems, 'combined turn too long'], speech);
  return problems.length ? fallback(input, problems, speech) : { text, usedFallback: false, problems: [], modelSpeech: speech };
};

const localizedStep = ({ currentStep, language }: SpeakTurnInput) =>
  [stepQuestion(currentStep, language), stepHint(currentStep, language)] as const;

const promptFor = (input: SpeakTurnInput, reason: 'question' | 'miss_twice', d: BrainDeps) => {
  const [question, hint] = localizedStep(input);
  return speakerPrompt({ reason, kind: input.item.kind, question: input.item.question, currentStep: { question, hint },
    childText: input.childText, language: input.language, returnQuestion: input.returnQuestion,
    note: safeNote(input), isLookedUpReference: input.isLookedUpReference }, d.profile);
};

export const speakTurn = async (d: BrainDeps, input: SpeakTurnInput): Promise<SpeakResult> => {
  const { reason, returnQuestion, signal, timeLeftMs, item } = input;
  if (input.source !== 'model' || (reason !== 'question' && reason !== 'miss_twice')) return { text: input.planText, usedFallback: false, problems: [] };
  const prompt = promptFor(input, reason, d);
  const speech = { question: returnQuestion, sentence: null };
  const meta = { purpose: 'teach-speak', ref: input.sessionRef ?? item.id, ...(input.sessionRef ? { worksheetId: item.id } : {}) };
  try {
    const raw = await beforeSpeechDeadline(signal, (callSignal) =>
      callOnce(d, { prompt, signal: callSignal, maxRetries: 0 }, meta, (text) => text), null, timeLeftMs);
    return raw === null ? fallback(input, ['speaker exceeded the 10 second limit or was cancelled'], speech) : validateReply(raw, input);
  } catch {
    return fallback(input, ['speaker provider failed'], speech);
  }
};

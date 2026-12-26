// T112b: pure texts, per-question state, unclear escalation, and part-by-part rules for missing-letter blanks.
import {
  blankSize, HESITATION_RE, readBlankReply, setsOf,
  type BlankReply, type MissingLetters,
} from '@tutor/shared';
import { isRecordHelp } from '../../brain/note-intent';

type BlankInfo = Parameters<typeof readBlankReply>[0];

export type LetterOpen = {
  readonly letters: string;
  readonly repeats: number;
};

export type LetterState = {
  readonly open?: LetterOpen;
  readonly parts: readonly (string | undefined)[];
  readonly unclear: 0 | 1 | 2 | 3;
  readonly offered: boolean;
};

export const EMPTY_STATE: LetterState = { parts: [], unclear: 0, offered: false };
export const STOP_LINE = '好的，我们先到这里。想再试的时候告诉我。';

const EN_ORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'] as const;
const ZH_ORDS = ['一', '二', '三', '四', '五', '六', '七', '八'] as const;
const STEP_OPEN_RE = /(?:What is the (?:first|second|third|fourth|fifth|sixth|seventh|eighth) missing letter\?|And the (?:second|third|fourth|fifth|sixth|seventh|eighth) one\?)$/i;
const OFFER_YES_RE = /^(?:可以|行|没问题|下一题)[吧啊呀的了]*[\s。！!.，,、~～]*$/;
const OFFER_NO_RE = /^(?:不好|不行|(?:我想)?再试一次|i want to try again)[吧啊呀的了]*[\s。！!.，,、~～]*$/i;

export const cleanState = (s: LetterState): LetterState | undefined =>
  (!s.open && !s.parts.some((p) => p !== undefined) && s.unclear === 0 && !s.offered ? undefined : s);

export const firstEmpty = (parts: readonly (string | undefined)[], size: number): number => {
  for (let i = 0; i < size; i++) {
    if (parts[i] === undefined) return i;
  }
  return size;
};

const exampleLetter = (spec: MissingLetters): 'Z' | 'Q' => {
  const s = setsOf(spec);
  const all = [spec.answer, ...spec.accepted, ...s.missingLetters, ...s.wholeSpellings, ...s.plainRight];
  return all.some((w) => /z/i.test(w)) || s.readings.some((r) => /z/i.test(r.word) || /z/i.test(r.missing)) ? 'Q' : 'Z';
};

export const whichPrompt = (spec: MissingLetters): string =>
  (blankSize(spec) > 1
    ? 'Which letters are missing? Just tell me the letters.'
    : 'Which letter is missing? Just tell me the letter.');

export const noPrompt = (spec: MissingLetters): string =>
  (blankSize(spec) > 1 ? 'Okay. What is the first missing letter?' : 'Okay. Which letter goes in the blank?');

export const stepPrompt = (step: number): string =>
  (step <= 0 ? 'What is the first missing letter?' : `And the ${EN_ORDS[step] ?? String(step + 1)} one?`);

export const unclearLine = (spec: MissingLetters, step: number, level: 1 | 2 | 3, hasNext: boolean): string => {
  if (level === 3) return hasNext ? '没关系，我们先做下一题，好吗？' : '没关系，我们先做到这里，好吗？';
  const ex = exampleLetter(spec);
  if (blankSize(spec) <= 1) {
    return level === 1
      ? `Tell me like this: the blank is ${ex}. Which letter goes in the blank?`
      : `可以这样说：空格里填 ${ex}。你觉得空格里填哪个字母？`;
  }
  const en = EN_ORDS[step] ?? 'first';
  const zh = ZH_ORDS[step] ?? '一';
  return level === 1
    ? `Tell me like this: the ${en} blank is ${ex}. What is the ${en} missing letter?`
    : `可以这样说：第${zh}个空格里填 ${ex}。你觉得第${zh}个空格里填哪个字母？`;
};

export const nextUnclearLevel = (count: 0 | 1 | 2 | 3): 1 | 2 | 3 => (count >= 2 ? 3 : ((count + 1) as 1 | 2));
export const toolUnclearLevel = (count: 0 | 1 | 2 | 3): 1 | 2 | 3 => (count === 0 ? 1 : count);

export const partsForUnclear = (spec: MissingLetters, state: LetterState): readonly (string | undefined)[] => {
  const size = blankSize(spec);
  return size > 1 && firstEmpty(state.parts, size) < size ? state.parts : [];
};

export const stepForUnclear = (spec: MissingLetters, state: LetterState): number => {
  const size = blankSize(spec);
  if (size <= 1) return 0;
  const idx = firstEmpty(state.parts, size);
  return idx < size ? idx : 0;
};

type PlaceResult = { ok: true; parts: readonly (string | undefined)[]; complete: boolean } | { ok: false };

const placeAt = (base: readonly (string | undefined)[], size: number, letters: string, at: number): PlaceResult => {
  if (at < 0 || at + letters.length > size) return { ok: false };
  const next = Array.from({ length: size }, (_, i) => base[i]);
  for (let i = 0; i < letters.length; i++) next[at + i] = letters[i];
  return { ok: true, parts: next, complete: firstEmpty(next, size) === size };
};

const placeNext = (base: readonly (string | undefined)[], size: number, letters: string): PlaceResult => {
  const next = Array.from({ length: size }, (_, i) => base[i]);
  const empties: number[] = [];
  for (let i = 0; i < size; i++) if (next[i] === undefined) empties.push(i);
  if (empties.length < letters.length) return { ok: false };
  for (let i = 0; i < letters.length; i++) next[empties[i]!] = letters[i];
  return { ok: true, parts: next, complete: firstEmpty(next, size) === size };
};

export const placePart = (spec: MissingLetters, prev: LetterState, letters: string, at?: number): PlaceResult => {
  const size = blankSize(spec);
  if (size <= 1 || !letters.length) return { ok: false };
  if (at !== undefined) {
    const base = prev.open && !prev.parts.some((p) => p !== undefined) ? [...prev.open.letters] : prev.parts;
    return placeAt(base, size, letters, at);
  }
  return placeNext(prev.open ? [] : prev.parts, size, letters);
};

const isAskingOnePart = (spec: MissingLetters, state: LetterState, lastLine: string): boolean => {
  if (blankSize(spec) <= 1 || state.open || state.offered) return false;
  if (state.unclear === 1 || state.unclear === 2 || state.parts.some((p) => p !== undefined)) return true;
  return STEP_OPEN_RE.test(lastLine.trim());
};

const stripLeadingHesitations = (said: string): string => {
  let rest = said.trim();
  while (rest) {
    const m = /^([^\s,，、。.!！]+)(?:[\s,，、。.!！]+|$)/.exec(rest);
    if (!m || !HESITATION_RE.test(m[1]!)) break;
    rest = rest.slice(m[0].length);
  }
  return rest;
};

const notAnAnswer = (reply: BlankReply): boolean => {
  if (reply.kind === 'unclear' || reply.kind === 'asking') return true;
  return reply.kind === 'no' && !reply.letters;
};

// Shared reader already decides when "why" is a question; approved T112 keeps exactly "I do not know" as the format line.
const KEEP_SHARED_RE = /\bwhy\b|^\s*i do not know[\s.!?。！？]*$/i;

const asHelpIfAsked = (reply: BlankReply, said: string): BlankReply =>
  (notAnAnswer(reply) && isRecordHelp(said) && !KEEP_SHARED_RE.test(said) ? { kind: 'help' } : reply);

/** Read a reply on a missing-letter blank; accepts one LETTER_NAME only while a single-letter step is open. */
export const readStepReply = (
  blankInfo: BlankInfo, spec: MissingLetters, state: LetterState, said: string, lastLine: string, isTool = false,
): BlankReply => {
  if (state.offered && !state.open) {
    const trimmed = said.trim();
    if (OFFER_YES_RE.test(trimmed)) return { kind: 'yes' };
    if (OFFER_NO_RE.test(trimmed)) return { kind: 'no' };
  }
  const reply = readBlankReply(blankInfo, said, isTool);
  if (reply.kind !== 'unclear' || !isAskingOnePart(spec, state, lastLine)) return asHelpIfAsked(reply, said);
  const rest = stripLeadingHesitations(said);
  if (!rest) return asHelpIfAsked(reply, said);
  const reread = readBlankReply(blankInfo, `the blank is ${rest}`, isTool);
  return asHelpIfAsked(reread.kind === 'part' ? reread : reply, said);
};

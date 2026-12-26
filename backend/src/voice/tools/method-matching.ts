import { spokenNumbers, type Subject } from '@tutor/shared';
import type { QuestionItem } from '../../memory/question-notes';
import type { PracticeState } from './practice';
import type { Sheet } from './sheet';

// Match spoken tool echo ("I have eight cards. blank are red.") while keeping digits, math operators and blanks distinct.
const BLANK_MARK = /_{2,}|(?<![A-Za-z0-9])_(?![A-Za-z0-9])|（\s*）|\(\s*\)|□+|\[填空\]|\bblank\b/gi;
const NUM_WORD = 'zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred';
const CALC_GROUP = new RegExp(`\\((?:[\\d０-９▢()\\s+\\-−×÷=<>*/＋－＝＜＞／＊.,．，]|\\b(?:${NUM_WORD})\\b)+\\)|[()]`, 'gi');
const CALC_TOKEN = new RegExp(`[\\d０-９▢]|\\b(?:${NUM_WORD})\\b`, 'i');
const OPERATOR = /[+\-−×÷=<>*/＋－＝＜＞／＊]/;
const keepGrouping = (text: string) => text.replace(/（/g, '(').replace(/）/g, ')').replace(CALC_GROUP, (part, at: number, source: string) => {
  if (!CALC_TOKEN.test(part)) return part.replace(/[()]/g, ' ');
  const before = source.slice(0, at).trimEnd().at(-1) ?? '';
  const after = source.slice(at + part.length).trimStart().at(0) ?? '';
  return OPERATOR.test(before + part + after) ? part : part.replace(/[()]/g, ' ');
});

const SENTENCE_PUNCT = /[.,!?;:'"“”‘’。，！？；：、…·[\]{}【】《》]/g;
const markDigitPunctuation = (s: string) => s.replace(/(?<=\d)[.:：、,，](?=\d)/g, 'mark');

const normMatch = (s: string, keepDigitPunctuation = false) => {
  const text = keepGrouping(s.replace(BLANK_MARK, '▢'));
  return spokenNumbers(keepDigitPunctuation ? markDigitPunctuation(text) : text)
    .toLowerCase()
    .replace(/\u2212/g, '-')
    .replace(SENTENCE_PUNCT, '')
    .replace(/(?<=\d)\s+(?=\d)/g, '\u0001')
    .replace(/\s+/g, '');
};

type SheetQuestion = { question: string; options?: readonly string[]; skill?: string };
// One question is picked once in a chat (N3): what the picker sees counts, not its place or its photo. Picture questions
// often share their words, so the skill counts too. A mark between digits stays: 3.5 is not 35, 8:30 is not 83:0.
const sameQuestion = (subject: Subject, { question, options = [], skill = '' }: SheetQuestion): { same?: string } => {
  const words = normMatch(question, true);
  return words ? { same: [subject, words, skill, ...options.map((o) => o.trim())].join('\n') } : {};
};

/** One question of a checked sheet, the same for the background explanation and for get_method. */
export const sheetQuestion = (key: string, subject: Subject, it: SheetQuestion): QuestionItem => ({
  key, subject, question: it.question, options: it.options ?? [], ...(it.skill ? { skill: it.skill } : {}), ...sameQuestion(subject, it),
});

const uniqueIndex = (matches: readonly boolean[]): number => {
  const first = matches.indexOf(true);
  return first >= 0 && matches.indexOf(true, first + 1) === -1 ? first : -1;
};

const guessSubject = (text: string): Subject =>
  (/[A-Za-z]{2,}/.test(text) && !/[\u3400-\u9fff]/.test(text) ? 'english' : 'math');

export const practiceItem = (state: PracticeState, id: number): QuestionItem | undefined => {
  const it = state.set.items[id - 1];
  if (!it) return undefined;
  const question = state.set.subject === 'english' ? it.q_en || it.q_zh : it.q_zh || it.q_en;
  return {
    key: `practice:${state.set.setId}:${id}`, subject: state.set.subject, question, options: it.choices,
    skill: it.topic || state.set.skill, ...(it.knowledgeId ? { knowledgeId: it.knowledgeId } : {}),
  };
};

const matchPractice = (norm: string, practice?: PracticeState): QuestionItem | undefined => {
  if (!practice || !norm) return undefined;
  const idx = uniqueIndex(practice.set.items.map((it) => normMatch(it.q_zh) === norm || normMatch(it.q_en) === norm));
  return idx >= 0 ? practiceItem(practice, idx + 1) : undefined;
};

const matchSheet = (norm: string, sheet?: Sheet): QuestionItem | undefined => {
  if (!sheet || !norm) return undefined;
  const found = sheet.items.flatMap((it, i) => (normMatch(it.question) === norm ? [sheetQuestion(`sheet:${sheet.worksheetId}:${i + 1}`, sheet.subject, it)] : []));
  if (new Set(found.map((it) => it.same)).size !== 1) return undefined;
  // Several places with one question (算式 and 答): no single item, but its words and choices are known.
  return found.length === 1 ? found[0] : { ...found[0], key: `talk:${sheet.subject}:${norm}` };
};

export const talkItem = (question: string, argSubject: Subject | undefined, sheet?: Sheet, practice?: PracticeState): QuestionItem => {
  const norm = normMatch(question);
  const found = matchPractice(norm, practice) ?? matchSheet(norm, sheet);
  if (found) return found;
  const subject = argSubject ?? practice?.set.subject ?? sheet?.subject ?? guessSubject(question);
  return { key: `talk:${subject}:${norm}`, subject, question, ...sameQuestion(subject, { question }) };
};

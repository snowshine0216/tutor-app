// Pure: the deterministic checks of the explanations for one checked sheet (docs/SPEC-qa.md Rule 2, T53): short Chinese
// sentences, step by step rather than the answer at once, every calculation true, a hint that never gives the answer.
// A calculation that crosses ten goes through 10 (凑十 / 破十, T53d). Whether the wording suits a 7-year-old is for the
// rubric judge (T53b).
import { exampleTrue, givesAnswer, type Subject } from '@tutor/shared';
import { alignExplanations, type Explanation } from '../../../backend/src/brain/explain';
import { parseExplain } from '../../../backend/src/brain/parse';
import type { ExplainInput } from '../../../backend/src/brain/prompts';
import { crossingOf, throughTen } from './make-ten';

export type ExplainSource = { subject: Subject; items: readonly ExplainInput[] };
export type ExplainCheck = 'unparsed' | 'missing' | 'sentences' | 'long-sentence' | 'equation' | 'answer-first' | 'no-answer' | 'hint-answer' | 'make-ten';
export type ExplainFinding = { check: ExplainCheck; detail: string };
export type ExplainResult = { explanations: Explanation[]; findings: ExplainFinding[] };

const MIN_SENTENCES = 3;
const MAX_SENTENCES = 6;
const MAX_SENTENCE = 30; // characters, spaces not counted
const LAST = 2; // "end with the answer": one of the last two sentences

export const sentencesOf = (text: string): string[] => text.split(/[。！？!?]|\.(?=\s|$)/).map((s) => s.trim()).filter(Boolean);
// ● dots are picture help the rules ask for (EXPLAIN_RULES), not words to read.
const width = (s: string) => s.replace(/[\s●]/g, '').length;

// Whether a sentence names the answer: as the hint guard judges it, and for a 语文 answer (characters) by inclusion.
const mentions = (text: string, answer: string) =>
  givesAnswer(text, answer) || (/\p{Script=Han}/u.test(answer) && text.replace(/\s/g, '').includes(answer.replace(/\s/g, '')));

// A formula step ("15-9=6") may end with the formula itself or with its result ("所以 Linda 摘了 6 个").
const endsWith = (sentence: string, correct: string) => {
  const result = correct.includes('=') ? correct.split(/[=＝]/).pop()?.trim() ?? '' : '';
  return mentions(sentence, correct) || (result !== '' && mentions(sentence, result));
};

const textFindings = (label: string, it: ExplainInput, e: Explanation): ExplainFinding[] => {
  const zh = e.explain_zh ?? '';
  const ss = sentencesOf(zh);
  const long = ss.filter((s) => width(s) > MAX_SENTENCE);
  const wrong = [zh, e.hint_zh ?? ''].flatMap(sentencesOf).filter((s) => !exampleTrue(s));
  const inQuestion = mentions(it.question, it.correct);
  const crossing = crossingOf(it.question);
  return [
    ...(ss.length < MIN_SENTENCES || ss.length > MAX_SENTENCES ? [{ check: 'sentences' as const, detail: `${label}: ${ss.length} sentences` }] : []),
    ...long.map((s) => ({ check: 'long-sentence' as const, detail: `${label}: ${width(s)} characters: ${s}` })),
    ...wrong.map((s) => ({ check: 'equation' as const, detail: `${label}: the calculator rejects "${s}"` })),
    ...(!inQuestion && ss.length && mentions(ss[0], it.correct) ? [{ check: 'answer-first' as const, detail: `${label}: the first sentence gives ${it.correct}` }] : []),
    ...(ss.slice(-LAST).some((s) => endsWith(s, it.correct)) ? [] : [{ check: 'no-answer' as const, detail: `${label}: does not end with the answer ${it.correct}` }]),
    ...(crossing && !throughTen(zh) ? [{ check: 'make-ten' as const, detail: `${label}: ${crossing} crosses ten but the explanation never goes through 10 (凑十 / 破十)` }] : []),
    ...(givesAnswer(e.hint_zh ?? '', it.correct, it.question) ? [{ check: 'hint-answer' as const, detail: `${label}: the hint "${e.hint_zh}" gives ${it.correct}` }] : []),
  ];
};

const parsed = (raw: string) => {
  try { return parseExplain(raw); } catch { return null; }
};

export const checkExplain = (src: ExplainSource, raw: string): ExplainResult => {
  const reply = parsed(raw);
  if (!reply) return { explanations: [], findings: [{ check: 'unparsed', detail: 'no JSON with an items list' }] };
  const explanations = alignExplanations(reply, src.items.length);
  const findings = src.items.flatMap((it, k): ExplainFinding[] => {
    const e = explanations[k];
    return e.explain_zh ? textFindings(`item ${k}`, it, e) : [{ check: 'missing', detail: `item ${k} (${it.question}) has no explanation` }];
  });
  return { explanations, findings };
};

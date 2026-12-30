// Pure: the examples of one rubric, from recorded practice replies, as a reader sees them (docs/SPEC-rubrics.md §2),
// and what the code check says about one shown text. The check is never put on a sheet.
import { hintGivesAnswer } from '@tutor/shared';
import { checkExplain } from '../explain';
import { lastText } from '../labels';
import { crossingOf, throughTen } from '../make-ten';
import { checkPractice } from '../practice';
import type { PracticeRecorded } from '../practice-jobs';
import type { Card } from './cards';

export type ByCode = 'E-method' | 'G-leak';
export type RecordedRubric = ByCode | 'G-start' | 'K-note' | 'E-mistake';
export type Recording = { file: string; recorded: readonly PracticeRecorded[] };
export type Example = { from: string; source: string; show: string };

type RawCall = { text?: string; error?: string };
type ExplainRec = {
  suite: 'explain';
  sheets: readonly { id: string; subject: 'math' | 'english' | 'chinese'; pickCalls: readonly { caseId: string; calls: readonly RawCall[] }[]; explainCalls: readonly RawCall[] }[];
};
type ExplainCaseSource = {
  notes: readonly { id: number; topic: string; state: string; note: string }[];
  sheets: readonly { id: string; cases: readonly { id: string; question: string; student: string; correct: string; options?: readonly string[] }[] }[];
};

// An operator beside a number or a blank: the question shows what to calculate. A word problem shows none.
const SHOWS_CALCULATION = /[\d)）□_?？]\s*[+＋\-−－×÷○]|[+＋\-−－×÷○]\s*[\d(（□_]/;
// A numeral run is one number ("十七"). A lone 一 is a number only before a measure word, not in 一共 or 一起.
const numbersIn = (question: string) => [...question.matchAll(/\d+|[零〇一二两三四五六七八九十百]+/g)]
  .filter((m) => m[0] !== '一' || /^[个只人本张支朵棵条块辆根颗头元角]/.test(question.slice(m.index + 1)));
// With no calculation shown, only a question with two numbers or more is a word problem.
const applies = (question: string) => !!crossingOf(question) || (!SHOWS_CALCULATION.test(question) && numbersIn(question).length >= 2);

// One field is one line, so the code check can read it back; line ends are trimmed so an editor changes nothing.
const lines = (fields: readonly (readonly [string, string | undefined])[]) =>
  fields.filter(([, v]) => v?.trim()).map(([name, v]) => `${name}：${v?.replace(/\s*\n\s*/g, ' ').trim()}`).join('\n');
const field = (show: string, name: string) => show.split('\n').find((l) => l.startsWith(`${name}：`))?.slice(name.length + 1) ?? '';

// Compare the whole printed calculation, so a card's 5 + 6 does not hide 10 ○ 5 + 6.
const calculationKey = (question: string) => question.normalize('NFKC').replace(/\s/g, '').replace(/^[^\d(□_]*:/, '')
  .replace(/−/g, '-').replace(/\(\)|_+|\?/g, '□').replace(/=□?$/, '');
const PRINTED_CALCULATION = /\d+\s*[+−-]\s*(?:\d+|\(\s*\)|□)(?:\s*[=○]\s*\d+)?/;

export const withoutCardQuestions = (card: Card, examples: Example[]): Example[] => {
  if (card.id !== 'E-method') return examples;
  const printed = Object.values(card.examples).flatMap((example) => example.match(PRINTED_CALCULATION)?.[0] ?? []);
  const used = new Set(printed.map(calculationKey));
  return examples.filter((e) => !used.has(calculationKey(field(e.show, '题目'))));
};

const explanations = (r: PracticeRecorded): string[] => {
  if (r.kind !== 'explain') return [];
  const reply = checkExplain(r.explain, lastText(r.calls)).explanations;
  return r.explain.items.flatMap((it, k) => {
    const explain = reply[k]?.explain_zh;
    return explain && applies(it.question)
      ? [lines([['题目', it.question], ['她写的', it.student || '（空白）'], ['正确答案', it.correct], ['讲解', explain]])] : [];
  });
};

const hints = (r: PracticeRecorded): string[] => {
  if (r.kind !== 'practice') return [];
  return checkPractice(r.practice, lastText(r.calls)).items.flatMap((it) => {
    // The hint she is given by default, as in the voice tool.
    const hint = r.practice.subject === 'english' ? it.hint_en || it.hint_zh : it.hint_zh || it.hint_en;
    return hint ? [lines([
      ['题目', it.q_zh], ['英文', it.q_en === it.q_zh ? '' : it.q_en], ['选项', it.choices.join(' / ')], ['答案', it.answer], ['提示', hint],
    ])] : [];
  });
};

export const examplesOf = (rubric: RecordedRubric, recordings: readonly Recording[]): Example[] =>
  recordings.flatMap(({ file, recorded }) => recorded.flatMap((r) =>
    (rubric === 'E-method' ? explanations(r) : rubric === 'K-note' || rubric === 'E-mistake' ? [] : hints(r))
      .map((show) => ({ from: file, source: r.id, show }))));

const lastReplyText = (calls: readonly RawCall[]): string => {
  const hit = [...calls].reverse().find((c) => typeof c.text === 'string');
  return hit?.text ?? '';
};

const pickedNotesText = (calls: readonly RawCall[], byId: ReadonlyMap<number, { topic: string; state: string; note: string }>): string => {
  const raw = lastReplyText(calls);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return '（无）';
  try {
    const ids = (JSON.parse(match[0])?.items?.[0]?.notes ?? []) as number[];
    const notes = ids.map((id) => byId.get(id)).filter((n): n is { topic: string; state: string; note: string } => Boolean(n));
    return notes.length ? notes.map((n) => `${n.topic}（${n.state}）：${n.note}`).join('；') : '（无）';
  } catch { return '（无）'; }
};

export const isExplainRecording = (v: unknown): v is ExplainRec =>
  Boolean(v && typeof v === 'object' && (v as { suite?: string }).suite === 'explain' && Array.isArray((v as { sheets?: unknown }).sheets));

const explainRowShow = (
  rubric: RecordedRubric,
  subject: 'math' | 'english' | 'chinese',
  it: { question: string; student: string; correct: string; options?: readonly string[] },
  exp: { explain_zh?: string; hint_zh?: string; hint_en?: string },
  notesText: string,
): string | null => {
  if (rubric === 'K-note' || rubric === 'E-mistake') {
    return lines([['题目', it.question], ['她写的', it.student || '（空白）'], ['正确答案', it.correct], ['学习记录', notesText], ['讲解', exp.explain_zh ?? '']]);
  }
  if (rubric === 'E-method') {
    return exp.explain_zh && applies(it.question)
      ? lines([['题目', it.question], ['她写的', it.student || '（空白）'], ['正确答案', it.correct], ['讲解', exp.explain_zh]])
      : null;
  }
  const hint = subject === 'english' ? exp.hint_en || exp.hint_zh : exp.hint_zh || exp.hint_en;
  return hint ? lines([['题目', it.question], ['选项', (it.options ?? []).join(' / ')], ['答案', it.correct], ['提示', hint]]) : null;
};

/** Examples from a T148 explain recording: never includes any code check result. */
export const explainExamplesOf = (rubric: RecordedRubric, file: string, rec: ExplainRec, source: ExplainCaseSource): Example[] => {
  const noteById = new Map(source.notes.map((n) => [n.id, n]));
  const sheetById = new Map(source.sheets.map((s) => [s.id, s]));
  return rec.sheets.flatMap((sheet) => {
    const def = sheetById.get(sheet.id);
    if (!def) return [];
    const pickByCase = new Map(sheet.pickCalls.map((p) => [p.caseId, p.calls]));
    const items = def.cases.map((c) => ({ question: c.question, student: c.student, correct: c.correct }));
    const exps = checkExplain({ subject: sheet.subject, items }, lastReplyText(sheet.explainCalls)).explanations;
    return def.cases.flatMap((c, k) => {
      const show = explainRowShow(rubric, sheet.subject, c, exps[k] ?? {}, pickedNotesText(pickByCase.get(c.id) ?? [], noteById));
      return show ? [{ from: file, source: `${sheet.id}#${c.id}`, show }] : [];
    });
  });
};

/** True is "fail"; false only means a reader is needed, never PASS. */
export const codeFlags = (rubric: ByCode, show: string): boolean => {
  if (rubric === 'E-method') return !!crossingOf(field(show, '题目')) && !throughTen(field(show, '讲解'));
  return hintGivesAnswer(field(show, '提示'), { answer: field(show, '答案'), q_zh: field(show, '题目'), q_en: field(show, '英文') });
};

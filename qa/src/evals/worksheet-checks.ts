// Pure: the deterministic checks of a generated worksheet against the options the parent chose (I3, T69). They read
// what she would get after the app's own clean-up (makeWorksheet / makePractice). Report-only, like the practice eval.
import { givesAnswer, hintGivesAnswer, type PracticeItem } from '@tutor/shared';
import type { FrontMatter } from '../../../backend/src/brain/worksheet';
import type { SheetCase } from './worksheet-cases';

export type SheetCheck = 'count' | 'coverage' | 'difficulty' | 'progressive' | 'requirement-range' | 'intro-leak' | 'hint-answer' | 'duplicate' | 'mistake-focus';
export type SheetFinding = { check: SheetCheck; detail: string };
export type SheetResult = { items: readonly PracticeItem[]; intro?: readonly FrontMatter[] };

const BANDS = { basic: [1, 2], medium: [3, 4], challenge: [5, 6] } as const;
const label = (k: number) => `q${k + 1}`;
const questionOf = (it: PracticeItem) => `${it.q_zh} ${it.q_en}`.trim();
const exprOf = (it: PracticeItem) => (it.check?.kind === 'arith' ? it.check.expr : '');
const numbers = (s: string) => (s.match(/\d+/g) ?? []).map(Number);

const countFindings = (items: readonly PracticeItem[], count: number): SheetFinding[] =>
  (items.length === count ? [] : [{ check: 'count', detail: `${items.length} questions, ${count} asked` }]);

const coverageFindings = (c: Extract<SheetCase, { kind: 'worksheet' }>, items: readonly PracticeItem[]): SheetFinding[] =>
  c.entries.filter((e) => !items.some((it) => it.knowledgeId === e.id)).map((e) => ({ check: 'coverage', detail: `no question for ${e.topic}` }));

const levelFindings = (difficulty: string | undefined, items: readonly PracticeItem[]): SheetFinding[] => {
  if (difficulty === 'progressive') {
    const ls = items.map((it) => it.level);
    const down = ls.some((l, k) => k > 0 && l < ls[k - 1]);
    const spread = new Set(ls).size >= Math.min(3, ls.length);
    return down || !spread ? [{ check: 'progressive', detail: `levels ${ls.join(', ')}` }] : [];
  }
  const band = difficulty ? BANDS[difficulty as keyof typeof BANDS] : undefined;
  if (!band) return [];
  return items.flatMap((it, k) => (it.level >= band[0] && it.level <= band[1] ? []
    : [{ check: 'difficulty' as const, detail: `${label(k)} level ${it.level} is outside ${difficulty} (${band[0]}–${band[1]})` }]));
};

// "数字都在20以内" / "20以内": no number in the calculation or the answer is larger.
const rangeFindings = (requirements: string | undefined, items: readonly PracticeItem[]): SheetFinding[] => {
  const cap = Number(requirements?.match(/(\d+)\s*以内/)?.[1] ?? NaN);
  if (!Number.isFinite(cap)) return [];
  return items.flatMap((it, k) => {
    const over = numbers(`${exprOf(it)} ${it.answer}`).filter((n) => n > cap);
    return over.length ? [{ check: 'requirement-range' as const, detail: `${label(k)}: ${over.join(', ')} > ${cap}` }] : [];
  });
};

const introFindings = (intro: readonly FrontMatter[], items: readonly PracticeItem[]): SheetFinding[] =>
  intro.flatMap((section) => section.body.split(/[。\n]/).map((l) => l.trim()).filter(Boolean).flatMap((line) => {
    const k = items.findIndex((it) => givesAnswer(line, it.answer, questionOf(it)));
    return k < 0 ? [] : [{ check: 'intro-leak' as const, detail: `${section.title}: "${line}" gives the answer of ${label(k)}` }];
  }));

const hintFindings = (items: readonly PracticeItem[]): SheetFinding[] =>
  items.flatMap((it, k) => [it.hint_zh ?? '', it.hint_en ?? ''].filter((h) => hintGivesAnswer(h, it))
    .map((h) => ({ check: 'hint-answer' as const, detail: `${label(k)}: "${h}"` })));

const norm = (s: string) => s.replace(/[\s\p{P}]/gu, '').toLowerCase();
const duplicateFindings = (items: readonly PracticeItem[]): SheetFinding[] => {
  const keys = items.map((it) => norm(questionOf(it)));
  return keys.flatMap((key, k) => (keys.indexOf(key) < k ? [{ check: 'duplicate' as const, detail: `${label(k)} repeats ${label(keys.indexOf(key))}` }] : []));
};

// The operation she practises is the one printed in the question (□ + 5 = 11 is addition, though the calculator checks 11-5).
const OPS = [{ re: /[-−]|减/, name: 'subtraction' }, { re: /\+|加/, name: 'addition' }] as const;
const mistakeFindings = (c: Extract<SheetCase, { kind: 'selection' }>, items: readonly PracticeItem[]): SheetFinding[] =>
  c.mistakes.flatMap((m) => {
    const op = OPS.find((o) => o.re.test(m.question));
    return !op || items.some((it) => op.re.test(questionOf(it))) ? [] : [{ check: 'mistake-focus' as const, detail: `no ${op.name} question for "${m.question}"` }];
  });

export const checkSheet = (c: SheetCase, r: SheetResult): SheetFinding[] => {
  const common = [...hintFindings(r.items), ...duplicateFindings(r.items)];
  if (c.kind === 'selection') return [...countFindings(r.items, 6), ...mistakeFindings(c, r.items), ...common];
  return [
    ...countFindings(r.items, c.options.count), ...coverageFindings(c, r.items), ...levelFindings(c.options.difficulty, r.items),
    ...rangeFindings(c.options.requirements, r.items), ...introFindings(r.intro ?? [], r.items), ...common,
  ];
};

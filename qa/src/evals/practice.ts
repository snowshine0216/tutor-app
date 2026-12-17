// Pure: the deterministic checks of one practice set (docs/SPEC-qa.md Rule 2, T53). They read the model's raw reply,
// so a question the app drops (D14) still counts against the model, and judge what she would see after the app's own
// clean-up (fixItem, cleanTip). Wording and clarity are for the rubric judge (T53b).
import {
  cleanTip, exampleTrue, fixItem, hasChinese, hintGivesAnswer, plausible, practiceDiversity, truthOf,
  type Check, type PracticeItem, type Subject,
} from '@tutor/shared';
import { extractJson } from '../../../backend/src/brain/parse';

export type PracticeSource = { subject: Subject; skill: string };
export type PracticeCheck =
  | 'unparsed' | 'count' | 'calculator' | 'unchecked' | 'levels' | 'range' | 'skill' | 'duplicate' | 'diversity' | 'tip' | 'choices' | 'hint-answer' | 'no-chinese';
export type Finding = { check: PracticeCheck; detail: string };
export type PracticeResult = { items: PracticeItem[]; findings: Finding[] };

type Raw = Record<string, unknown>;
const SIX = 6;
const GRADE_1_MAX = 100;
const SKILL_MAJORITY = 4;

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const numbersIn = (s: string) => (s.match(/\d+/g) ?? []).map(Number);

/** The largest number the skill names ("20以内" → 20, "6～10" → 10); Grade 1 never goes past 100. */
export const rangeCap = (skill: string): number => Math.min(GRADE_1_MAX, Math.max(0, ...numbersIn(skill)) || GRADE_1_MAX);

const rawItems = (raw: string): { items: Raw[]; tip: unknown } | null => {
  try {
    const r = extractJson(raw) as { items?: unknown; tip?: unknown };
    return Array.isArray(r.items) ? { items: r.items.filter((x): x is Raw => !!x && typeof x === 'object'), tip: r.tip } : null;
  } catch {
    return null;
  }
};

const label = (k: number) => `q${k + 1}`;

const droppedReason = (x: Raw): string => {
  const truth = truthOf(x.check as Check | undefined);
  if (truth !== null && !plausible(truth)) return `the formula gives ${truth}, not a Grade 1 answer`;
  if (truth !== null && str(x.answer) === String(truth)) return 'answer does not solve the displayed exercise';
  return `answer ${str(x.answer)} ≠ calculator ${truth}`;
};

const calculatorFindings = (raw: readonly Raw[]): Finding[] =>
  raw.flatMap((x, k) => (fixItem({ ...x, level: Number(x.level) || 0 } as Parameters<typeof fixItem>[0]) ? []
    : [{ check: 'calculator' as const, detail: `${label(k)} dropped: ${str(x.q_zh) || str(x.q_en) ? droppedReason(x) : 'empty question'}` }]));

const levelFindings = (items: readonly PracticeItem[]): Finding[] => {
  const ls = items.map((x) => x.level);
  const bad = ls.some((l, k) => l < 1 || l > SIX || (k > 0 && l < ls[k - 1]));
  return bad ? [{ check: 'levels', detail: `levels ${ls.join(', ')}` }] : [];
};

// "3 + 1 = □", "□ + 2 = 4", "9 ○ 6 + 4": a question she must calculate; a clock, a shape or counting dots has nothing to check.
const SHOWS_CALCULATION = /[\d□_]\s*[+\-−×÷]\s*[\d□_]|○/;

const checkText = (c: Check | undefined) => (c?.kind === 'arith' ? c.expr : c?.kind === 'compare' ? `${c.left} ${c.right}` : '');

const mathFindings = (src: PracticeSource, items: readonly PracticeItem[]): Finding[] => {
  if (src.subject !== 'math') return [];
  const cap = rangeCap(src.skill);
  return items.flatMap((x, k) => {
    const unchecked = SHOWS_CALCULATION.test(`${x.q_zh} ${x.q_en}`) && (!x.check || truthOf(x.check) === null)
      ? [{ check: 'unchecked' as const, detail: `${label(k)}: answer ${x.answer} is not checked by the calculator` }] : [];
    const over = numbersIn(`${checkText(x.check)} ${x.answer}`).filter((n) => n > cap);
    const range = over.length ? [{ check: 'range' as const, detail: `${label(k)}: ${over.join(', ')} > ${cap} (${src.skill})` }] : [];
    return [...unchecked, ...range];
  });
};

const OPERATION: readonly [RegExp, string, (c: Check | undefined) => boolean][] = [
  [/进位加法/, 'addition', (c) => c?.kind === 'arith' && c.expr.includes('+')],
  [/退位减法/, 'subtraction', (c) => c?.kind === 'arith' && /[-−]/.test(c.expr)],
  [/比大小/, 'comparison', (c) => c?.kind === 'compare'],
];

const skillFindings = (src: PracticeSource, items: readonly PracticeItem[]): Finding[] => {
  const op = OPERATION.find(([re]) => re.test(src.skill));
  if (!op || !items.length) return [];
  const hits = items.filter((x) => op[2](x.check)).length;
  return hits >= Math.min(SKILL_MAJORITY, items.length) ? [] : [{ check: 'skill', detail: `${hits} of ${items.length} questions are ${op[1]} (${src.skill})` }];
};

const norm = (s: string) => s.replace(/[\s\p{P}]/gu, '').toLowerCase();
const duplicateFindings = (items: readonly PracticeItem[]): Finding[] => {
  const keys = items.map((x) => `${norm(x.q_zh)}|${norm(x.q_en)}`);
  return keys.flatMap((key, k) => (keys.indexOf(key) < k ? [{ check: 'duplicate' as const, detail: `${label(k)} repeats ${label(keys.indexOf(key))}` }] : []));
};

const tipFindings = (tip: unknown): Finding[] => {
  if (!cleanTip(tip)) return [{ check: 'tip', detail: 'no printable tip' }];
  const examples = (tip as { examples?: unknown }).examples;
  const wrong = (Array.isArray(examples) ? examples : []).map(str).filter((e) => !exampleTrue(e));
  return wrong.map((e) => ({ check: 'tip' as const, detail: `example dropped by the calculator: ${e}` }));
};

const choiceFindings = (src: PracticeSource, raw: readonly Raw[]): Finding[] => {
  if (src.subject === 'math') return [];
  return raw.flatMap((x, k) => {
    const choices = Array.isArray(x.choices) ? x.choices.map(str) : [];
    if (src.subject === 'english') {
      if (choices.length === 0) return [];
      const unique = new Set(choices.map((c) => c.trim()).filter(Boolean));
      return unique.size >= 2 && choices.includes(str(x.answer)) ? []
        : [{ check: 'choices' as const, detail: `${label(k)}: choices ${JSON.stringify(choices)}, answer ${str(x.answer)}` }];
    }
    return choices.length === 3 && choices.includes(str(x.answer)) ? []
      : [{ check: 'choices' as const, detail: `${label(k)}: choices ${JSON.stringify(choices)}, answer ${str(x.answer)}` }];
  });
};

const noChineseFindings = (src: PracticeSource, raw: readonly Raw[]): Finding[] => {
  if (src.subject !== 'english') return [];
  return raw.flatMap((x, k) => {
    const choices = Array.isArray(x.choices) ? x.choices.map(str) : [];
    const fields = [str(x.q_zh), str(x.q_en), ...choices, str(x.answer), str(x.hint_en), str(x.hint_zh)];
    return fields.some(hasChinese) ? [{ check: 'no-chinese' as const, detail: `${label(k)} contains Chinese characters` }] : [];
  });
};

// Measured on the reply as sent: the app removes such a hint (T53c), so this counts how often the model still tried.
const answerOf = (x: Raw) => { const t = truthOf(x.check as Check | undefined); return t === null ? str(x.answer) : String(t); };
const hintFindings = (raw: readonly Raw[]): Finding[] =>
  raw.flatMap((x, k) => [str(x.hint_zh), str(x.hint_en)]
    .filter((h) => hintGivesAnswer(h, { answer: answerOf(x), q_zh: str(x.q_zh), q_en: str(x.q_en) }))
    .map((h) => ({ check: 'hint-answer' as const, detail: `${label(k)}: the hint "${h}" gives the answer ${answerOf(x)}` })));

export const checkPractice = (src: PracticeSource, raw: string): PracticeResult => {
  const r = rawItems(raw);
  if (!r) return { items: [], findings: [{ check: 'unparsed', detail: 'no JSON with an items list' }] };
  const items = r.items.map((x) => fixItem({ ...x, level: Number(x.level) || 0 } as Parameters<typeof fixItem>[0]))
    .filter((x): x is PracticeItem => x !== null).slice(0, SIX);
  const count = items.length < SIX ? [{ check: 'count' as const, detail: `${items.length} of ${SIX} questions usable (${r.items.length} in the reply)` }]
    : r.items.length > SIX ? [{ check: 'count' as const, detail: `${r.items.length} questions in the reply, ${SIX} asked` }] : [];
  return {
    items,
    findings: [
      ...count, ...calculatorFindings(r.items), ...levelFindings(items), ...mathFindings(src, items), ...skillFindings(src, items),
      ...duplicateFindings(items), ...practiceDiversity(items, src.skill, src.subject).map((detail): Finding => ({ check: 'diversity', detail })),
      ...tipFindings(r.tip), ...choiceFindings(src, r.items), ...noChineseFindings(src, r.items), ...hintFindings(r.items),
    ],
  };
};

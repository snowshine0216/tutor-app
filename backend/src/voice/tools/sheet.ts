// The checked worksheet inside a voice session (pure). Unsure readings and wrong answers are confirmed out loud before any verdict
// (CLAUDE.md); every verdict comes from the calculator (shared/verify.ts), never from the voice model.
import {
  answerKeyMatch, equationTrue, homeworkAttempts, itemStatus, needsConfirm, truthOf, verifyItem,
  type AttemptInput, type GradedItem, type Subject,
} from '@tutor/shared';

export type SheetInput = { rightOptions?: string[]; notes?: string[]; worksheetId: string; subject: Subject; title: string; items: GradedItem[]; skipped?: string[] };
export type Sheet = SheetInput & { skipped: string[]; confirmed: readonly number[] }; // ids are 1-based item positions

export const newSheet = (g: SheetInput): Sheet => ({ ...g, items: g.items.map(verifyItem), skipped: g.skipped ?? [], confirmed: [] });

// Waiting for her to confirm the reading: unsure readings, and every wrong answer — nothing is marked wrong
// before the reading is confirmed (CLAUDE.md), however sure the model was.
const unconfirmed = (it: GradedItem) => needsConfirm(it) || itemStatus(it) === 'wrong';
export const pendingIds = (s: Sheet): Set<number> =>
  new Set(s.items.flatMap((it, i) => (unconfirmed(it) && !s.confirmed.includes(i + 1) ? [i + 1] : [])));

const readAs = (it: GradedItem) => it.student_answer.trim() || '（空着）';
const explainOf = (it: GradedItem, subject: Subject) =>
  (subject === 'english' ? it.explain_en || it.explain_zh : it.explain_zh || it.explain_en) ?? '';

const optionsOf = (it: GradedItem) => (it.options?.length ? { options: it.options } : {});

const settled = (it: GradedItem, id: number, subject: Subject) => {
  const status = itemStatus(it);
  const head = { id, ...(it.n !== undefined ? { n: it.n } : {}), ...(it.part ? { part: it.part } : {}), question: it.question, ...optionsOf(it), her_answer: readAs(it), status };
  if (status === 'right') return head;
  if (status === 'suspect') return { ...head, note: '这题需要大人看一下，先跳过' };
  return { ...head, correct_answer: it.correct_answer, explain: explainOf(it, subject), hint: it.hint_zh || it.hint_en || '' };
};

export const sheetForVoice = (s: Sheet) => {
  const pending = pendingIds(s);
  const items = s.items.map((it, i) =>
    (pending.has(i + 1) ? { id: i + 1, question: it.question, ...optionsOf(it), read_as: readAs(it), status: 'needs_confirm' as const } : settled(it, i + 1, s.subject)));
  const count = (st: string) => items.filter((x) => x.status === st).length;
  return {
    subject: s.subject, title: s.title, notes: s.notes ?? [], rightOptions: s.rightOptions ?? [],
    counts: { right: count('right'), wrong: count('wrong'), blank: count('blank'), needs_confirm: pending.size },
    confirm_first: items.filter((x) => x.status === 'needs_confirm').map(({ id, question, read_as, ...rest }) => ({ id, question, ...('options' in rest ? { options: rest.options } : {}), read_as })),
    items, skipped: s.skipped,
    next: '先一题一题确认 confirm_first 里的读数（“我看到你写的是…，对吗？”），她确认或更正后调用 record_attempt(source=homework)。'
      + '然后先夸做对的，再从错题开始，一步一步引导，不要一下子说出答案。skipped 是照片里没拍全的题，请她补拍。',
  };
};

const isMath = (it: GradedItem) => truthOf(it.check) !== null;

// A changed reading of a non-calculator item is compared with the answer key (no extra paid model call).
const remark = (it: GradedItem, answer: string): GradedItem => {
  const next = verifyItem({ ...it, student_answer: answer });
  if (answer === it.student_answer || isMath(next) || next.check?.kind === 'match' || !answer) return next;
  const keyOk = answerKeyMatch(answer, it.correct_answer, it.accepted_answers) && (it.check?.kind !== 'equation' || equationTrue(answer) !== false);
  return { ...next, is_correct: keyOk, error_type: keyOk ? '' : it.error_type || 'careless' };
};

export const confirmReading = (s: Sheet, id: number, answer: string) => {
  const it = s.items[id - 1];
  if (!Number.isInteger(id) || !it) return { sheet: s, verdict: { error: `没有第 ${id} 题` } };
  const changed = answer.trim() !== it.student_answer.trim();
  const next = remark(changed ? { ...it, ...NO_EXPLANATION } : it, answer.trim());
  const sheet: Sheet = {
    ...s, items: s.items.map((x, i) => (i === id - 1 ? next : x)), confirmed: [...new Set([...s.confirmed, id])],
  };
  const { status: _s, ...rest } = settled(next, id, s.subject);
  return { sheet, verdict: { ...rest, right: itemStatus(next) === 'right', checked_by: isMath(next) ? 'calculator' : 'answer key' } };
};

// D28: wrong / blank items to explain in the background (ids are 1-based positions), and merging the result in.
export type SheetExplanation = { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string };
const needsHelp = (it: GradedItem) => { const st = itemStatus(it); return st === 'wrong' || st === 'blank'; };

export const explainNeeds = (s: Sheet) => s.items.flatMap((it, i) => (needsHelp(it)
  ? [{ id: i + 1, input: { question: it.question, student: it.student_answer, correct: it.correct_answer, ...(it.part ? { part: it.part } : {}) } }]
  : []));

// readAs = the reading each explanation was written for: a reading she has corrected since keeps none (review).
export const withSheetExplanations = (s: Sheet, ids: readonly number[], exps: readonly SheetExplanation[], readAs: readonly string[]): Sheet => {
  const byId = new Map(ids.map((id, k) => [id, { e: exps[k] ?? {}, read: readAs[k] }]));
  return { ...s, items: s.items.map((it, i) => { const x = byId.get(i + 1); return x && x.read === it.student_answer ? { ...it, ...x.e } : it; }) };
};
const NO_EXPLANATION = { explain_zh: undefined, explain_en: undefined, hint_zh: undefined, hint_en: undefined };

// Steps of one printed question share n when they carry a part (same rule as problemsOf).
const stepKey = (it: GradedItem, i: number) => (it.part && it.n !== undefined ? `n${it.n}` : `#${i}`);

export const sheetAttempts = (s: Sheet): AttemptInput[] => {
  const pending = pendingIds(s);
  const blocked = new Set(s.items.flatMap((it, i) => (pending.has(i + 1) ? [stepKey(it, i)] : [])));
  const items = s.items.filter((it, i) => !blocked.has(stepKey(it, i)));
  return items.length ? homeworkAttempts({ ...s, items }) : [];
};

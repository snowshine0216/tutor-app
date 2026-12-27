// The checked worksheet inside a voice session (pure). Unsure readings and wrong answers are confirmed out loud before any verdict
// (CLAUDE.md); every verdict comes from the calculator (shared/verify.ts), never from the voice model.
import {
  acceptedOf, answerKeyMatch, equationTrue, homeworkAttempts, homeworkOccurrences, itemStatus, needsConfirm, truthOf, verifyItem,
  type AttemptInput, type GradedItem, type ItemOccurrence, type StudyPoint, type Subject,
} from '@tutor/shared';
import { afterFixed, afterRight, afterWrong, askNext, READ_ENGLISH, TEACH_FIRST } from './turns';

export type SheetInput = { rightOptions?: string[]; notes?: string[]; points?: StudyPoint[]; worksheetId: string; subject: Subject; title: string; items: GradedItem[]; skipped?: string[] };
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
  const hint = subject === 'english' ? it.hint_en || it.hint_zh : it.hint_zh || it.hint_en;
  return { ...head, correct_answer: it.correct_answer, explain: explainOf(it, subject), hint: hint ?? '' };
};

const teachFirst = (s: Sheet) => (s.subject !== 'math' && s.notes?.length ? { teach_first: s.notes } : {});
const isNotesOnlySheet = (s: Sheet) => s.items.length === 0 && Boolean(s.points?.length);
// A question cut off by the photo edge is still a question: she photographs it again (T143).
const CUT_NEXT = {
  english: 'This page has key points, and at least one question was cut off in the photo (see skipped). After the key points, ask her to take a photo of the skipped questions again. ',
  other: '这一页有知识点，还有题目没拍全（见 skipped）。讲完知识点，请她把没拍全的题重新拍一张。',
};
const NO_QUESTIONS_NEXT = { english: 'This page has only key points and no questions. ', other: '这一页只有知识点，没有题目。' };
const notesOnlyNext = ({ subject, skipped }: Sheet) => (skipped.length ? CUT_NEXT : NO_QUESTIONS_NEXT)[subject === 'english' ? 'english' : 'other'] + (subject === 'english'
  ? 'Teach the points in English first (switch to Chinese only if she asks or does not understand), one at a time in at most 2 short sentences, ending each turn with a short question. Do NOT talk about answers, scores, or question 1.'
  : '一次讲一个知识点（每次最多两句短句），每轮末尾问一个简短的小问题。不要提答案、分数或第 1 题。');

const notesForVoice = (s: Sheet) => ({
  subject: s.subject, title: s.title, notes: s.notes ?? [], points: s.points ?? [],
  rightOptions: s.rightOptions ?? [], items: [], skipped: s.skipped, next: notesOnlyNext(s),
});

export const sheetForVoice = (s: Sheet) => {
  if (isNotesOnlySheet(s)) return notesForVoice(s);
  const pending = pendingIds(s);
  const items = s.items.map((it, i) =>
    (pending.has(i + 1) ? { id: i + 1, question: it.question, ...optionsOf(it), read_as: readAs(it), status: 'needs_confirm' as const } : settled(it, i + 1, s.subject)));
  const count = (st: string) => items.filter((x) => x.status === st).length;
  return {
    subject: s.subject, title: s.title, notes: s.notes ?? [], rightOptions: s.rightOptions ?? [],
    counts: { right: count('right'), wrong: count('wrong'), blank: count('blank'), needs_confirm: pending.size },
    confirm_first: items.filter((x) => x.status === 'needs_confirm').map(({ id, question, read_as, ...rest }) => ({ id, question, ...('options' in rest ? { options: rest.options } : {}), read_as })),
    items, skipped: s.skipped, ...teachFirst(s),
    next: (s.subject === 'english' ? READ_ENGLISH : '') + (s.subject !== 'math' && s.notes?.length ? TEACH_FIRST : '')
      + '先一题一题确认 confirm_first 里的读数（“我看到你写的是…，对吗？”），她确认或更正后调用 record_attempt(source=homework)。'
      + '然后先夸做对的，再从错题开始，一步一步引导，不要一下子说出答案。每题讲完问她要不要做下一题。skipped 是照片里没拍全的题，请她补拍。',
  };
};

const isMath = (it: GradedItem) => truthOf(it.check) !== null;

// A changed reading of a non-calculator item is compared with the answer key (no extra paid model call).
const remark = (it: GradedItem, answer: string): GradedItem => {
  const next = verifyItem({ ...it, student_answer: answer });
  if (answer === it.student_answer || isMath(next) || next.check?.kind === 'match' || !answer) return next;
  const keyOk = answerKeyMatch(answer, it.correct_answer, acceptedOf(it)) && (it.check?.kind !== 'equation' || equationTrue(answer) !== false);
  return { ...next, is_correct: keyOk, error_type: keyOk ? '' : it.error_type || 'careless' };
};

// missed = she had confirmed a wrong answer to this question before (F5: then every option is gone through).
const verdictNext = (it: GradedItem, subject: Subject, missed: boolean) => {
  const status = itemStatus(it);
  const options = Boolean(it.options?.length);
  if (status === 'right') return missed ? afterFixed(subject, { options }) : afterRight(subject);
  return status === 'suspect' ? `这题需要大人看一下，先跳过。${askNext(subject)}` : afterWrong(subject, { onPaper: true, options });
};

// H1 (D58, R69): reading a question is just reading it; method and tips wait until she asks how.
const readOnly = (subject: Subject) => '她请你读题或问题目意思时，只读题，不讲方法、不给提示：'
  + (subject === 'english' ? '题目和所有选项都用英语读一遍，不加解释。' : '英文写的数学题先只用中文逐句翻译完整题意，然后停下。')
  + '从第一句读完整，不能省略背景。她明确问怎么做时，才给一个小提示。';

// B3: the photo's own text for the voice tutor, verbatim and in printed order: questions, options, notes, right column.
export const sheetText = (s: Sheet | undefined, n?: number) => {
  if (!s) return { notes: [], questions: [], rightOptions: [], next: '还没有作业照片。请她拍一张，再调用 check_homework。' };
  const questions = s.items.map((it, i) => ({ id: i + 1, ...(it.n !== undefined ? { n: it.n } : {}), ...(it.part ? { part: it.part } : {}), question: it.question, ...optionsOf(it) }))
    .filter((q) => n === undefined || q.n === n);
  const notes = s.notes ?? [];
  const points = s.points ?? [];
  const rightOptions = s.rightOptions ?? [];
  const found = questions.length > 0 || notes.length > 0 || points.length > 0 || rightOptions.length > 0;
  const boxesFirst = s.subject !== 'math' && n === undefined && notes.length ? 'notes 是纸上的知识点和方法提示：读题之前先像老师一样把它们一个一个讲清楚，不能跳过。' : '';
  const read = isNotesOnlySheet(s)
    ? notesOnlyNext(s)
    : (s.subject === 'english' ? READ_ENGLISH : '') + boxesFirst + '这是照片上的原文。按原文和纸上顺序读，保留字母，每次读她问的那一项。'
      + readOnly(s.subject) + '读完等她回答。';
  const cut = isNotesOnlySheet(s) && s.skipped.length > 0;
  return { notes, ...(points.length ? { points } : {}), ...(cut ? { skipped: s.skipped } : {}), questions, rightOptions, next: found ? read : `照片上没有读到${n === undefined ? '这部分' : `第 ${n} 题`}的文字。请她指一指在哪里，或者重新拍这一块，不能猜。` };
};

// F6 (D45): the tutor's first line about a new photo; the knowledge boxes come first when the sheet has them (F4).
const notesOnlyOpener = ({ subject, skipped }: Sheet) => {
  const cut = skipped.length > 0;
  if (subject === 'english') return `${cut ? 'I can see key points, and a question that is cut off in the photo.' : 'I can see a page of key points with no questions!'} Let's learn the first key point together. Ready?`;
  return `${cut ? '我看到了知识点，还有题目没拍全，等会儿再拍一张。' : '这一页只有知识点，没有题目！'}我们一个一个来学，先看第一个知识点，好吗？`;
};

export const sheetOpener = (s: Sheet) => {
  if (isNotesOnlySheet(s)) return notesOnlyOpener(s);
  const boxes = s.subject !== 'math' && Boolean(s.notes?.length);
  if (s.subject === 'english') return `I can see your new worksheet! ${boxes ? "Let's learn the key points at the top first. Ready?" : 'Shall we start with question 1?'}`;
  return `新作业我看到啦！${boxes ? '我们先学一学上面的知识点，好吗？' : '我们从第一题开始，好吗？'}`;
};

export const confirmReading = (s: Sheet, id: number, answer: string) => {
  const it = s.items[id - 1];
  if (!Number.isInteger(id) || !it) return { sheet: s, verdict: { error: `没有第 ${id} 题` } };
  const changed = answer.trim() !== it.student_answer.trim();
  const next = remark(changed ? { ...it, ...NO_EXPLANATION } : it, answer.trim());
  const sheet: Sheet = {
    ...s, items: s.items.map((x, i) => (i === id - 1 ? next : x)), confirmed: [...new Set([...s.confirmed, id])],
  };
  const missed = s.confirmed.includes(id) && itemStatus(it) === 'wrong';
  const { status: _s, ...rest } = settled(next, id, s.subject);
  return { sheet, verdict: { ...rest, right: itemStatus(next) === 'right', checked_by: isMath(next) ? 'calculator' : 'answer key', next: verdictNext(next, s.subject, missed) } };
};

// D28: wrong / blank items to explain in the background (ids are 1-based positions), and merging the result in.
export type SheetExplanation = { explain_zh?: string; explain_en?: string; hint_zh?: string; hint_en?: string };
const needsHelp = (it: GradedItem) => { const st = itemStatus(it); return st === 'wrong' || st === 'blank'; };

export const explainNeeds = (s: Sheet) => s.items.flatMap((it, i) => (needsHelp(it)
  ? [{ id: i + 1, input: { question: it.question, student: it.student_answer, correct: it.correct_answer, ...(it.part ? { part: it.part } : {}), ...(it.skill ? { skill: it.skill } : {}), ...optionsOf(it) } }]
  : []));

// readAs = the reading each explanation was written for: a reading she has corrected since keeps none (review).
export const withSheetExplanations = (s: Sheet, ids: readonly number[], exps: readonly SheetExplanation[], readAs: readonly string[]): Sheet => {
  const byId = new Map(ids.map((id, k) => [id, { e: exps[k] ?? {}, read: readAs[k] }]));
  return { ...s, items: s.items.map((it, i) => { const x = byId.get(i + 1); return x && x.read === it.student_answer ? { ...it, ...x.e } : it; }) };
};
const NO_EXPLANATION = { explain_zh: undefined, explain_en: undefined, hint_zh: undefined, hint_en: undefined };

// Steps of one printed question share n when they carry a part (same rule as problemsOf).
const stepKey = (it: GradedItem, i: number) => (it.part && it.n !== undefined ? `n${it.n}` : `#${i}`);

const settledItems = (s: Sheet): GradedItem[] => {
  const pending = pendingIds(s);
  const blocked = new Set(s.items.flatMap((it, i) => (pending.has(i + 1) ? [stepKey(it, i)] : [])));
  return s.items.filter((it, i) => !blocked.has(stepKey(it, i)));
};

export const sheetAttempts = (s: Sheet): AttemptInput[] => {
  const items = settledItems(s);
  return items.length ? homeworkAttempts({ ...s, items }) : [];
};

// Parallel to sheetAttempts: the printed-question occurrence of each saved attempt, for the server's figure binding.
export const sheetOccurrences = (s: Sheet): (ItemOccurrence | undefined)[] => homeworkOccurrences({ items: settledItems(s) });

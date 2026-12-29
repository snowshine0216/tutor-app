import { resolveProfile, spokenNumbers } from '@tutor/shared';
import { expect, it, vi } from 'vitest';
import type { PracticeSet } from '../../brain/practice';
import { ON, OFF } from '../../figures/feature';
import { EMPTY_NOTES, sheetNotes } from '../../memory/question-notes';
import type { ChosenNotes } from '../../memory/notes';
import { voiceTools } from '../../routes/voice';
import { loadSettings } from '../../settings/repo';
import { openDb } from '../../store/db';
import { testConfig } from '../../test-config';
import { nextFocusFrom } from '../relay-focus';
import { sheetQuestion, methodResult, toToolOutput } from './get-method';
import { call, clock, defer, enLesson, make, makeEntry } from './get-method-fixtures';
import { readingKit } from './reading';
import { makeTools, type ToolDeps } from './runner';

const grouped = '8-(3+2)';
const regrouped = '8-3+2';
const set: PracticeSet = {
  setId: 'add', subject: 'math', skill: '加法', tip: null, model: 'fake',
  items: [{ level: 1, q_zh: '8+5=?', q_en: '', answer: '13', check: { kind: 'arith', expr: '8+5' }, choices: [], hint_zh: '先凑十' }],
};
const nextSet: PracticeSet = { ...set, setId: 'subtract', skill: '减法', items: [{
  ...set.items[0], q_zh: '8-5=?', answer: '3', check: { kind: 'arith', expr: '8-5' }, hint_zh: '数一数',
}] };
const practice = (skill = '加法') => call('make_practice', { skill });
const attempt = (answer: string) => call('record_attempt', { source: 'practice', id: 1, answer });
const runner = (overrides: Partial<ToolDeps>) => makeTools({
  askBrowser: async () => ({}), practice: async ({ skill }) => skill === '减法' ? nextSet : set,
  learner: () => { throw new Error('unused'); }, save: () => {}, show: () => {}, ...overrides,
});

it('VOICE: a slow practice verdict is stale after the set changes and its attempt stays saved', { meta: { guards: ['R341.2'] } }, async () => {
  const started = defer<void>();
  const gate = defer<ChosenNotes>();
  const save = vi.fn<ToolDeps['save']>();
  const notes = vi.fn().mockResolvedValueOnce(EMPTY_NOTES).mockImplementationOnce(() => { started.resolve(); return gate.promise; });
  const tools = runner({ notes, save });
  await tools.run([practice()]);
  await tools.run([attempt('10')]);
  const old = tools.run([attempt('11')]);
  await started.promise;
  expect(save).toHaveBeenCalledWith([expect.objectContaining({ student: '11', right: false })]);
  await tools.run([practice('减法')]);
  gate.resolve({ via: 'pick', notes: [make] });
  expect((await old)[0].output).toEqual({ stale: true, next: expect.any(String) });
  expect(save).toHaveBeenCalledTimes(1);
});

const savingRunner = (figures: typeof OFF | typeof ON) => {
  const db = openDb(':memory:');
  const unavailable = () => ({ missing: 'test' });
  const deps = { db, figures, config: testConfig(), pickBrain: unavailable, brainFor: unavailable };
  const { save } = voiceTools(deps, loadSettings(db), resolveProfile());
  db.exec(`CREATE TRIGGER fail_save AFTER INSERT ON attempts BEGIN SELECT RAISE(ABORT, 'save failed'); END`);
  return { db, tools: runner({ save }), rows: () => db.prepare('SELECT student, is_right FROM attempts').all() };
};

const checkRetry = async (figures: typeof OFF | typeof ON) => {
  const { db, tools, rows } = savingRunner(figures);
  try {
    await tools.run([practice()]);
    expect((await tools.run([attempt('13')]))[0].output).toMatchObject({ error: expect.stringContaining('save failed') });
    expect(rows()).toEqual([]);
    db.exec('DROP TRIGGER fail_save');
    expect((await tools.run([attempt('13')]))[0].output).toMatchObject({ right: true, tries: 1 });
    expect((await tools.run([attempt('13')]))[0].output).toMatchObject({ done: true });
    expect(rows()).toEqual([{ student: '13', is_right: 1 }]);
  } finally { db.close(); }
};

it('VOICE: a failed database save rolls back and practice retry saves exactly once', { meta: { guards: ['R341.3'] } }, async () => {
  await checkRetry(OFF);
  await checkRetry(ON);
});

const navigation = () => {
  const video = defer<{ taskId: string; status: 'queued'; estimateCny: number }>();
  const started = defer<void>();
  const lesson = { ...enLesson, questions: [...enLesson.questions, { ...enLesson.questions[0], n: 3 }] };
  let focus = 1;
  const show = vi.fn();
  const kit = readingKit(lesson, { judgeAnswers: true, autoNext: true, focus: () => focus, onAdvance: (n) => { focus = n; }, show,
    video: () => { started.resolve(); return video.promise; } });
  return { kit, started, video, show, focus: (n: number) => { focus = n; kit.setFocus(n); } };
};
const right = (n: number) => call('check_answer', { n, answer: 'b. is' });
const next = (id?: string) => call('next_question', {}, id);
const clip = call('make_video', { topic: 'demo' });

it('VOICE: a late next_question does not advance the question newly in focus', { meta: { guards: ['R341.4'] } }, async () => {
  const h = navigation();
  await h.kit.run([right(1)]);
  const late = h.kit.run([clip, next()]);
  await h.started.promise;
  h.focus(2);
  await h.kit.run([right(2)]);
  h.video.resolve({ taskId: 'fake', status: 'queued', estimateCny: 0 });
  expect((await late)[1].output).toMatchObject({ moved: false });
  expect(h.show).not.toHaveBeenCalledWith(expect.objectContaining({ view: 'nextQuestion' }));
});

it('VOICE: next_question accepts focus changes made by its own batch', { meta: { guards: ['R341.14'] } }, async () => {
  const h = navigation();
  h.video.resolve({ taskId: 'fake', status: 'queued', estimateCny: 0 });
  const batch = [right(1), next('first'), clip, right(2), next('second')];
  const responses = await h.kit.run(batch);
  expect(responses[1].output).toMatchObject({ moved: true, n: 2 });
  expect(responses[4].output).toMatchObject({ moved: true, n: 3 });
  expect(nextFocusFrom(batch, responses)).toBe(3);
});

it('ONCE: grouping parentheses distinguish the cached arithmetic questions', { meta: { guards: ['R341.5'] } }, async () => {
  const items = [grouped, regrouped, '8−（3+2）'].map((question, k) => sheetQuestion(String(k), 'math', { question }));
  const pick = vi.fn(async () => [[1], [2]]);
  const chosen = await sheetNotes(new Map(), { entries: () => [make, clock], picker: () => pick }, items);
  expect(chosen.map((c) => c.notes.map((n) => n.id))).toEqual([[1], [2], [1]]);
});

it('VOICE: matching keeps grouped arithmetic distinct and ignores word parentheses', { meta: { guards: ['R341.15'] } }, async () => {
  const notes = vi.fn(async () => EMPTY_NOTES);
  const items = [grouped, regrouped, 'Find (the answer)', '8 ___ 5'].map((q_zh) => ({ ...set.items[0], q_zh }));
  const tools = runner({ notes, practice: async () => ({ ...set, items }) });
  await tools.run([practice()]);
  const cases = ['8−（3+2）', regrouped, 'Find the answer', '8 ( ) 5', '8 （ ） 5'];
  await Promise.all(cases.map((question) => tools.run([call('get_method', { question })])));
  expect(notes.mock.calls).toEqual(items.concat(items[3]).map((it, k) => [
    expect.objectContaining({ key: `practice:add:${Math.min(k + 1, 4)}`, question: it.q_zh }),
  ]));
});

const homework = {
  ok: true as const,
  sheet: {
    worksheetId: 'w-zu', subject: 'chinese', title: '组词', skipped: [] as string[],
    items: [{ question: '组词：困', student_answer: '困倦', read_confidence: 1, correct_answer: '困倦', is_correct: true, check: { kind: 'none' as const } }],
  },
};
const talk = (save: ToolDeps['save'] = () => {}) => makeTools({
  askBrowser: async () => homework, practice: async () => set, learner: () => { throw new Error('unused'); }, save, show: () => {},
});
const recorded = async (source: 'homework' | 'practice', answer: string) => {
  const saved: { student: string }[] = [];
  const tools = talk((list) => { saved.push(...list.map((a) => ({ student: a.student }))); });
  if (source === 'homework') await tools.run([call('check_homework')]);
  else await tools.run([practice()]);
  const output = (await tools.run([call('record_attempt', { source, id: 1, answer })]))[0].output as { not_an_answer?: boolean; right?: boolean };
  return { refused: output.not_an_answer === true, right: output.right ?? null, saved };
};

it('VOICE: a method, everyday or hint phrase sent to record_attempt is not an answer', { meta: { guards: ['R341.23'] } }, async () => {
  const asks = ['怎么做？', 'when do I use is', '什么时候用 is', '这题怎么选', '给个提示'] as const;
  const sources = ['homework', 'practice'] as const;
  const rows = await Promise.all(sources.flatMap((source) => asks.map((answer) => recorded(source, answer))));
  expect(rows.map(({ refused, saved }) => ({ refused, saved }))).toEqual(rows.map(() => ({ refused: true, saved: [] })));
});

it('VOICE: a short 组词 or word answer stays a wrong answer on record_attempt', { meta: { guards: ['R341.24'] } }, async () => {
  const words = ['困难', '解释', '帮助', '不知道', 'how', 'why', '为什么', '不会'] as const;
  const sources = ['homework', 'practice'] as const;
  const rows = await Promise.all(sources.flatMap((source) => words.map((answer) => recorded(source, answer))));
  expect(rows.map(({ refused, right }) => ({ refused, right }))).toEqual(rows.map(() => ({ refused: false, right: false })));
});

it('VOICE: spoken numbers in parentheses match the stored grouping', { meta: { guards: ['R341.25'] } }, async () => {
  const notes = vi.fn(async () => EMPTY_NOTES);
  const items = ['What is 8 - (3 + 2)?', 'What is 8 - 3 + 2?', 'Find (the answer)', '8 ___ 5'].map((q_zh) => ({ ...set.items[0], q_zh }));
  const tools = runner({ notes, practice: async () => ({ ...set, items }) });
  await tools.run([practice()]);
  const cases = ['What is eight - (three + two)?', 'What is 8 - (3 + 2)?', 'What is eight - three + two?', 'Find the answer', '8 ( ) 5'] as const;
  await Promise.all(cases.map((question) => tools.run([call('get_method', { question })])));
  expect(notes.mock.calls).toEqual([
    [expect.objectContaining({ key: 'practice:add:1' })],
    [expect.objectContaining({ key: 'practice:add:1' })],
    [expect.objectContaining({ key: 'practice:add:2' })],
    [expect.objectContaining({ key: 'practice:add:3' })],
    [expect.objectContaining({ key: 'practice:add:4' })],
  ]);
});

it('VOICE: note and pitfall limits apply after spelling numbers on the wire', { meta: { guards: ['R341.10'] } }, () => {
  const note = '8 cards '.repeat(200);
  const pitfalls = '8 cards '.repeat(50);
  const edge = 'a'.repeat(1497) + ' 101';
  const entries = [makeEntry(1, 'english', 'cards', note, pitfalls), makeEntry(2, 'english', 'edge', edge)];
  const result = methodResult({ via: 'pick', notes: entries });
  const output = toToolOutput('method', result).output as typeof result;
  expect(output.notes.map((n) => [n.note, n.pitfalls])).toEqual([
    [spokenNumbers(note).slice(0, 1500), spokenNumbers(pitfalls).slice(0, 300)], [edge.slice(0, 1500), ''],
  ]);
});

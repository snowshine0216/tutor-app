import { describe, expect, it } from 'vitest';
import { fakeProvider } from './fake';
import { gradePhoto } from './grade';
import type { GradeReply } from './parse';
import { askLesson, readLesson } from './reading';
import { newSheet, sheetForVoice, sheetOpener, sheetText } from '../voice/tools/sheet';
import { makeTools } from '../voice/tools/runner';
import type { KeyedLesson } from './reading-parse';

// Review of T143: a page that has questions is never presented as a page without them.
const points = [{ text: 'Key Points 1: Hello', explain: '用来打招呼。' }];
const image = { mime: 'image/png', base64: 'cut-photo' };
const deps = (provider: ReturnType<typeof fakeProvider>) => ({
  provider, effort: 'low' as const, record: () => {}, now: () => new Date('2026-12-26T00:00:00Z'),
});
const question = (label: string) => ({ label, sentence: `${label} + 1 =`, meaning: '算一算。', prompt: '等于几？' });
const page = (labels: string[], shown: string[]) =>
  JSON.stringify({ visibleLabels: labels, subject: 'math', points, questions: shown.map(question) });

describe('a retry that only finds the notes', () => {
  it('never replaces a first reply that already showed a question', { meta: { guards: ['R358.18'] } }, async () => {
    const provider = fakeProvider([page(['19', '20'], ['19']), page([], [])]);
    const lesson = await readLesson(deps(provider), image, '');
    expect(lesson.questions.map(q => q.label)).toEqual(['19']);
    expect(lesson.skipped).toEqual(['20']);
    expect(provider.calls).toHaveLength(2);
  });

  it('names a question the first reply listed but could not copy', { meta: { guards: ['R358.23'] } }, async () => {
    const notes = JSON.stringify({ visibleLabels: null, subject: 'math', points, questions: [] });
    for (const first of [page(['19'], []), JSON.stringify({ subject: 'math', points, questions: [{ label: '19', sentence: '' }] })]) {
      const provider = fakeProvider([first, notes]);
      const lesson = await readLesson(deps(provider), image, '');
      expect(lesson).toMatchObject({ questions: [], points, skipped: ['19'] });
      const out = await askLesson(deps(provider), { lesson, turns: [] }, '有题目吗？', async () => '');
      expect(out.reply).toMatch(/没读清楚/);
      expect(out.reply).not.toMatch(/没有题目/);
      expect(provider.calls).toHaveLength(2);
    }
  });
});

describe('a retry that finds other questions', () => {
  const read = async (first: string, second: string) => readLesson(deps(fakeProvider([first, second])), image, '');

  it('names every question an earlier reply listed and the final page lacks', { meta: { guards: ['R358.27'] } }, async () => {
    for (const first of [page(['19', '20'], []), page(['19', '20', '21'], ['19', '20'])]) {
      const lesson = await read(first, page(['20'], ['20']));
      expect(lesson.questions.map(q => q.label)).toEqual(['20']);
      expect(lesson.skipped).toContain('19');
    }
  });

  it('counts repeated labels and survives a blank one in the first list', { meta: { guards: ['R358.29'] } }, async () => {
    expect((await read(page(['1', '1', '2'], []), page(['1', '2'], ['1', '2']))).skipped).toEqual(['1']);
    const holed = JSON.stringify({ subject: 'math', points, visibleLabels: ['19', null, ' '], questions: [] });
    expect((await read(holed, page(['20'], ['20']))).skipped).toEqual(['19']);
    expect((await read(page(['19', '19.'], []), page(['20'], ['20']))).skipped).toEqual(['19', '19']);
  });

  it('remembers the listed questions of a first reply that is malformed elsewhere', { meta: { guards: ['R358.30'] } }, async () => {
    for (const broken of [{ visibleLabels: ['19'], questions: null }, { visibleLabels: [19, {}], questions: [] }]) {
      const lesson = await read(JSON.stringify({ subject: 'math', points, ...broken }), page([], []));
      expect(lesson).toMatchObject({ questions: [], skipped: ['19'] });
    }
    const dotted = JSON.stringify({ subject: 'math', points, visibleLabels: ['19', '20'], questions: [question('19.')] });
    expect((await read(dotted, page(['20'], ['20']))).skipped).toEqual(['19']);
  });

  it('reads 19. and 19 as one question number in one call, even on a crowded page', { meta: { guards: ['R358.31'] } }, async () => {
    const labels = Array.from({ length: 16 }, (_, i) => String(i + 19));
    const provider = fakeProvider([page(labels, labels.map(label => `${label}.`))]);
    const lesson = await readLesson(deps(provider), image, '');
    expect(lesson.questions.map(q => q.label)).toEqual(labels.slice(0, 15));
    expect(lesson.skipped).toEqual(['34']);
    expect(provider.calls).toHaveLength(1);
  });

  it('remembers the number of a first reply in the old one-question shape', { meta: { guards: ['R358.32'] } }, async () => {
    const flat = JSON.stringify({ label: '19', sentence: '', subject: 'math', points });
    expect((await read(flat, page(['20'], ['20']))).skipped).toEqual(['19']);
    expect((await read(page(['.'], []), page([], []))).skipped).toBeUndefined();
    for (const heading of [{ label: 'Key Points' }, { n: 19 }]) {
      const noQuestion = JSON.stringify({ subject: 'unsupported', points, ...heading }); // no sentence: not a question
      expect((await read(noQuestion, page([], []))).skipped).toBeUndefined();
    }
  });

  it('adds no false warning for a guessed position or a label written slightly differently', { meta: { guards: ['R358.28'] } }, async () => {
    const guessed = JSON.stringify({ subject: 'math', points, questions: [{ sentence: '' }] });
    expect((await read(guessed, page(['19'], ['19']))).skipped).toBeUndefined();
    expect((await read(page(['19.'], []), page(['19'], ['19']))).skipped).toBeUndefined();
    expect((await read(page(['19'], []), page(['19.'], ['19.']))).skipped).toBeUndefined();
    const dotted = JSON.stringify({ subject: 'math', points, visibleLabels: ['1', '2', '3'], questions: ['1.', '2.', '3.'].map(question) });
    expect((await read(dotted, page(['1', '2', '3'], ['1', '2', '3']))).skipped).toBeUndefined();
    expect((await read(page(['.', '20'], []), page(['20'], ['20']))).skipped).toBeUndefined();
  });
});

describe('a notes page with a question cut off by the photo edge', () => {
  const sheetData = (subject: 'english' | 'chinese') =>
    ({ worksheetId: 'w-cut', subject, title: 'Key Points', items: [], points, skipped: ['第3题右边没拍全'] });

  it('tells her a question was cut off and never says there are none', { meta: { guards: ['R358.19'] } }, () => {
    for (const subject of ['english', 'chinese'] as const) {
      const sheet = newSheet(sheetData(subject));
      for (const said of [sheetForVoice(sheet).next, sheetText(sheet).next, sheetOpener(sheet)]) {
        expect(said).toMatch(/cut off|没拍全/);
        expect(said).not.toMatch(/and no questions|with no questions|没有题目/);
      }
      expect(sheetForVoice(sheet).skipped).toEqual(['第3题右边没拍全']);
      expect(sheetText(sheet)).toMatchObject({ skipped: ['第3题右边没拍全'] });
    }
  });

  it('sends the cut-off question to the Talk page', { meta: { guards: ['R358.20'] } }, () => {
    const shown: object[] = [];
    const unused = async () => { throw new Error('unused'); };
    const learner = () => ({ total: 0, accuracy: null, days14: 0, weakest: '', bySkill: [], historySkills: [], errors: [], recentMistakes: [], reviewFirst: [] });
    const tools = makeTools({ askBrowser: unused, practice: unused, learner, save: () => {}, show: (m) => shown.push(m) });
    expect(tools.newPhoto({ ok: true, sheet: sheetData('english') })).not.toHaveProperty('error');
    expect(shown).toContainEqual(expect.objectContaining({ view: 'sheet', skipped: ['第3题右边没拍全'] }));
  });
});

describe('checking a notes page twice', () => {
  const store = () => {
    const kept = new Map<string, GradeReply>();
    return { get: (k: string) => kept.get(k) ?? null, put: (k: string, r: GradeReply) => { kept.set(k, r); }, stats: () => ({ entries: 0, hits: 0, bytes: 0 }), clear: () => 0 };
  };
  const twice = async (skipped: unknown[]) => {
    const provider = fakeProvider([JSON.stringify({ subject: 'english', title: 't', points, items: [], skipped })]);
    const input = { image, subject: 'auto' as const, cache: store() };
    const first = await gradePhoto(deps(provider), input);
    await gradePhoto(deps(provider), input);
    return { first, calls: provider.calls.length };
  };

  it('reads again when a question was cut off, and reuses a whole page of notes', { meta: { guards: ['R358.24'] } }, async () => {
    expect((await twice(['第3题右边没拍全'])).calls).toBe(2);
    expect((await twice([])).calls).toBe(1);
  });

  it('ignores blank cut-off notes, so a whole notes page never asks for a new photo', { meta: { guards: ['R358.25'] } }, async () => {
    expect((await twice([null, '  '])).first.skipped).toEqual([]);
  });
});

it('answers a question about a notes-only lesson without a model call', { meta: { guards: ['R358.21'] } }, async () => {
  const provider = fakeProvider([]);
  const lesson: KeyedLesson = { id: 'n1', subject: 'english', points, questions: [] };
  const out = await askLesson(deps(provider), { lesson, turns: [] }, 'What is this?', async () => '');
  expect(out.reply).toMatch(/only key points and no questions/);
  expect(provider.calls).toHaveLength(0);
});

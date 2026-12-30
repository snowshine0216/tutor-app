import { describe, expect, it } from 'vitest';
import { fakeProvider } from './fake';
import { gradePhoto } from './grade';
import { parseGrade } from './parse';
import { gradePrompt } from './prompts';
import { parseLesson, readLesson, readPrompt } from './reading';
import { findQuestion, recordTurn } from '../memory/reading';
import { openDb } from '../store/db';
import { OFF } from '../figures/feature';
import type { KeyedLesson } from './reading-parse';

const image = { mime: 'image/png', base64: 'notes-photo' };
const deps = (provider: ReturnType<typeof fakeProvider>) => ({
  provider, effort: 'low' as const, record: () => {}, now: () => new Date('2026-12-26T00:00:00Z'),
});

const LONG_TEXT = `Key Points\n${'Unit 3 Greeting words: hello, hi, good morning. '.repeat(22)}`.slice(0, 1050);
const LONG_EXPLAIN = '这一页总结了打招呼和自我介绍的常用句型，还有询问名字和来源的表达方式，先一句一句读熟再做下一页练习。'.repeat(7).slice(0, 380);
const samplePoints = [
  { text: 'Key Points 1: Ask about names\nWhat is your name? My name is Toby.', explain: '用来问别人的名字和回答自己的名字。' },
  { text: 'Key Points 2: Polite words\nPlease. Thank you. You are welcome.', explain: '学习常用的礼貌用语。' },
];
const notesLesson: KeyedLesson = { id: 'notes-1', subject: 'english', points: samplePoints, questions: [] };

describe('notes-only reading page', () => {
  it('succeeds in one model call when a page has usable points and empty questions', { meta: { guards: ['R358.1'] } }, async () => {
    const provider = fakeProvider([JSON.stringify({ visibleLabels: [], subject: 'english', points: samplePoints, questions: [] })]);
    const lesson = await readLesson(deps(provider), image, '');
    expect(lesson.questions).toEqual([]);
    expect(lesson.points).toEqual(samplePoints);
    expect(lesson.subject).toBe('english');
    expect(provider.calls).toHaveLength(1);
  });

  it('rejects and retries when visibleLabels or corrupt questions appear alongside points, or when both are empty', { meta: { guards: ['R358.2'] } }, async () => {
    const withLabels = JSON.stringify({ visibleLabels: ['1'], subject: 'english', points: samplePoints, questions: [] });
    const withCorrupt = JSON.stringify({ visibleLabels: [], subject: 'english', points: samplePoints, questions: [{ label: '1', sentence: '' }] });
    const emptyBoth = JSON.stringify({ visibleLabels: [], subject: 'english', points: [], questions: [] });
    expect(() => parseLesson(withLabels)).toThrow('No readable questions');
    expect(() => parseLesson(withCorrupt)).toThrow('No readable questions');
    expect(() => parseLesson(emptyBoth)).toThrow('No readable questions');
    const retryLabels = fakeProvider([withLabels, withLabels]);
    await expect(readLesson(deps(retryLabels), image, '')).rejects.toMatchObject({ code: 'bad_reply' });
    expect(retryLabels.calls).toHaveLength(2);
    const retryCorrupt = fakeProvider([withCorrupt, withCorrupt]);
    await expect(readLesson(deps(retryCorrupt), image, '')).rejects.toMatchObject({ code: 'bad_reply' });
    expect(retryCorrupt.calls).toHaveLength(2);
  });

  it('preserves full-page notes up to ~1200 chars and explains up to 400 chars while staying bounded', { meta: { guards: ['R358.3'] } }, () => {
    const parsed = parseLesson(JSON.stringify({
      visibleLabels: [], subject: 'english',
      points: [{ text: LONG_TEXT, explain: LONG_EXPLAIN }, { text: 'x'.repeat(2000), explain: 'y'.repeat(800) }],
      questions: [],
    }));
    expect(parsed.points?.[0]).toEqual({ text: LONG_TEXT, explain: LONG_EXPLAIN });
    expect(parsed.points?.[1].text.length).toBeLessThanOrEqual(1600);
    expect(parsed.points?.[1].text.length).toBeGreaterThan(1200);
    expect(parsed.points?.[1].explain.length).toBeLessThanOrEqual(600);
    expect(parsed.points?.[1].explain.length).toBeGreaterThan(400);
  });

  it('reading prompt allows notes-only pages, forbids invented questions, splits sections, and ignores edge sheets', { meta: { guards: ['R358.4'] } }, () => {
    const prompt = readPrompt('');
    expect(prompt).toMatch(/只有知识点|没有题目/);
    expect(prompt).toMatch(/questions.*\[\]|空数组/);
    expect(prompt).toMatch(/不要.*编|不能.*编|禁止.*编/);
    expect(prompt).toMatch(/拆成.*多条|一个小节一条|每个小节/);
    expect(prompt).toMatch(/相邻|旁边.*纸|边缘/);
    expect(prompt).toMatch(/知识点.*都读不清|题目和知识点.*读不清/);
  });

  it('findQuestion and recordTurn handle a notes-only lesson without crashing', { meta: { guards: ['R358.5'] } }, async () => {
    expect(findQuestion(notesLesson, 1)).toBeUndefined();
    const db = openDb(':memory:');
    expect(recordTurn(db, { dataDir: '/tmp', feature: OFF }, { lesson: notesLesson }, 1)).toBeNull();
    db.close();
  });
});

describe('notes-only grading', () => {
  it('gradePhoto accepts a notes-only page with items: [] and points, keeps notes meaning intact, and rejects empty or corrupt items', { meta: { guards: ['R358.6'] } }, async () => {
    const provider = fakeProvider([JSON.stringify({ subject: 'english', title: 'Unit 3 Key Points', points: samplePoints, notes: ['Key Points'], items: [] })]);
    const out = await gradePhoto(deps(provider), { image, subject: 'auto' });
    expect(out.items).toEqual([]);
    expect(out.points).toEqual(samplePoints);
    expect(out.notes).toEqual(['Key Points']);
    expect(provider.calls).toHaveLength(1);

    const p = gradePrompt('auto');
    expect(p).toMatch(/points/);
    expect(p).toMatch(/only.*key points|study notes|知识点/i);
    expect(parseGrade(JSON.stringify({ subject: 'english', title: 't', points: samplePoints, items: [] })).points).toEqual(samplePoints);

    await expect(gradePhoto(deps(fakeProvider([JSON.stringify({ subject: 'english', title: 'Empty', items: [] })])), { image, subject: 'auto' }))
      .rejects.toMatchObject({ code: 'no_items' });
    await expect(gradePhoto(deps(fakeProvider([JSON.stringify({ subject: 'english', title: 'Bad', points: samplePoints, items: [{ n: 1, question: '' }] })])), { image, subject: 'auto' }))
      .rejects.toMatchObject({ code: 'no_items' });
  });
});

// Seen live 2026-12-26: Qwen filled points and left the empty question list out altogether.
describe('notes-only reply without its empty list', () => {
  const bare = { subject: 'english', title: 'Key Points', points: samplePoints };
  const reads = (reply: object) => { const p = fakeProvider([JSON.stringify(reply), JSON.stringify(reply)]); return { p, run: readLesson(deps(p), image, '') }; };
  const grades = (reply: object) => { const p = fakeProvider([JSON.stringify(reply), JSON.stringify(reply)]); return { p, run: gradePhoto(deps(p), { image, subject: 'auto' }) }; };

  it('counts as an empty list when the notes are usable, in one call', { meta: { guards: ['R358.10'] } }, async () => {
    const read = reads(bare);
    expect(await read.run).toMatchObject({ questions: [], points: samplePoints });
    const grade = grades(bare);
    expect(await grade.run).toMatchObject({ items: [], points: samplePoints });
    expect([read.p.calls.length, grade.p.calls.length]).toEqual([1, 1]);
  });

  it('stays a bad reply when the notes are unusable or the list is malformed', { meta: { guards: ['R358.11'] } }, async () => {
    for (const reply of [{ ...bare, points: [] }, { ...bare, points: [{ text: 'only text' }] }, { ...bare, items: 'none', questions: 'none' }]) {
      await expect(reads(reply).run).rejects.toMatchObject({ code: 'bad_reply' });
      await expect(grades(reply).run).rejects.toMatchObject({ code: 'bad_reply' });
    }
    await expect(reads({ ...bare, visibleLabels: ['1'] }).run).rejects.toMatchObject({ code: 'bad_reply' });
  });
});

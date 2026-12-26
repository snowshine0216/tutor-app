import { describe, expect, it } from 'vitest';
import { fakeProvider } from './fake';
import { gradePhoto } from './grade';
import { parseGrade } from './parse';
import { gradePrompt } from './prompts';
import { assessTurn, parseLesson, readLesson } from './reading';
import { readPrompt } from './reading-prompt';
import { findQuestion } from './reading-turn-rules';
import { newSheet, sheetAttempts, sheetForVoice, sheetOpener, sheetText } from '../voice/tools/sheet';
import { makeTools } from '../voice/tools/runner';
import { kitFor } from '../voice/tools/notes-kit';
import { runReadingMethod, withReadingWrongNotes } from '../voice/tools/reading-method';
import { recordTurn } from '../memory/reading';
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

  it('questionAt, askLesson, recordTurn and voice reading tools handle a notes-only lesson without crashing', { meta: { guards: ['R358.5'] } }, async () => {
    expect(findQuestion(notesLesson, 1)).toBeUndefined();
    expect(assessTurn({ lesson: notesLesson, turns: [] }, '你好')).toEqual({ kind: 'none' });
    const db = openDb(':memory:');
    expect(recordTurn(db, { dataDir: '/tmp', feature: OFF }, { lesson: notesLesson, turns: [] }, 1, { kind: 'help' })).toBeNull();
    expect(await runReadingMethod(notesLesson, {}, () => undefined)).toEqual({ notes: [], next: expect.any(String) });
    const wrong = { checked: true, right: false, next: 'n' };
    expect(await withReadingWrongNotes(notesLesson, wrong, () => undefined, async () => ({ via: 'none', notes: [] }))).toEqual(wrong);
  });

  it('gives the voice tutor a kit that never grades, moves on or saves on a notes-only page', { meta: { guards: ['R358.16'] } }, async () => {
    const saved: unknown[] = [];
    const kit = kitFor(notesLesson, { autoNext: true, onAnswer: (...answer) => { saved.push(answer); } });
    expect(kit.resolveTurn('你好')).toEqual({ kind: 'continue' });
    expect([kit.guide('你好'), kit.autoAdvance('下一题'), kit.directAnswer('apple')]).toEqual([undefined, undefined, undefined]);
    expect(() => kit.noteBotTurn('hello')).not.toThrow();
    const out = await kit.run([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'a' } }]);
    expect(out).toEqual([{ callId: 'c1', output: expect.objectContaining({ checked: false, not_an_answer: true }) }]);
    expect(kit.specs).toEqual([]);
    expect(saved).toEqual([]);
  });
});

describe('notes-only grading and Talk flow', () => {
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

  const sheetData = { worksheetId: 'w-notes', subject: 'english' as const, title: 'Key Points', items: [], points: samplePoints };

  it('Talk tools accept a notes-only sheet, teach points one at a time in English first, and save no attempts', { meta: { guards: ['R358.7'] } }, () => {
    const sheet = newSheet(sheetData);
    const voice = sheetForVoice(sheet);
    expect(voice).toMatchObject({ subject: 'english', items: [], points: samplePoints });
    for (const key of ['confirm_first', 'counts']) expect(voice).not.toHaveProperty(key);
    for (const rule of [/English first/, /one at a time/i, /short question/i, /do not.*answers, scores, or question 1/i]) expect(voice.next).toMatch(rule);
    expect(sheetOpener(sheet)).toMatch(/key point/i);
    expect(sheetOpener(sheet)).not.toMatch(/question 1/i);
    expect(sheetText(sheet).points).toEqual(samplePoints);
    expect(sheetAttempts(sheet)).toEqual([]);
  });

  it('a notes-only photo is shown on the Talk page and nothing is saved when the chat ends', { meta: { guards: ['R358.17'] } }, () => {
    const shown: object[] = [];
    const saved: unknown[] = [];
    const unused = async () => { throw new Error('unused'); };
    const learner = () => ({ total: 0, accuracy: null, days14: 0, weakest: '', bySkill: [], historySkills: [], errors: [], recentMistakes: [], reviewFirst: [] });
    const tools = makeTools({ askBrowser: unused, practice: unused, learner, save: (list) => saved.push(...list), show: (m) => shown.push(m) });
    expect(tools.newPhoto({ ok: true, sheet: sheetData })).not.toHaveProperty('error');
    expect(shown).toContainEqual(expect.objectContaining({ view: 'sheet', items: [], points: samplePoints }));
    tools.flush();
    expect(saved).toEqual([]);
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

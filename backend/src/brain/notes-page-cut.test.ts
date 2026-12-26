import { describe, expect, it } from 'vitest';
import { fakeProvider } from './fake';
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

it('answers a question about a notes-only lesson without a model call', { meta: { guards: ['R358.21'] } }, async () => {
  const provider = fakeProvider([]);
  const lesson: KeyedLesson = { id: 'n1', subject: 'english', points, questions: [] };
  const out = await askLesson(deps(provider), { lesson, turns: [] }, 'What is this?', async () => '');
  expect(out.reply).toMatch(/only key points and no questions/);
  expect(provider.calls).toHaveLength(0);
});

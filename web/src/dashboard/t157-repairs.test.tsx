import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, type AttemptRow } from '../api';
import { mistakesNote } from '../pages/Practice';
import { cancelAfterLostAnswer, initialAddDraft, saveAddedQuestion, type AddDeps } from './add-question';
import { saveAttemptWithPhoto } from './attempt-photo';
import { PracticeSelection } from './PracticeSelection';
import { practiceForSelection } from './selection';
import { handleTopicSearchEnter, topicPageNumber } from './TopicTagPicker';

const rowOf = (over: Partial<AttemptRow>): AttemptRow => ({
  id: 'a1', ts: 1, day: '2026-12-29', source: 'practice', subject: 'math', skill: '口算',
  question: '1+1=', student: '3', correct: '2', right: false, err: 'careless', ...over,
});

const checkLostRetry = async () => {
  const foundRow = rowOf({ id: 'lost-1', added: 'wrong', question: 'first' });
  const calls: string[] = [];
  const depsWithFound: AddDeps = {
    postAdded: vi.fn(async () => { calls.push('post'); throw new TypeError('Failed to fetch'); }),
    putPhoto: vi.fn(async () => undefined),
    getAttempt: vi.fn(async () => { calls.push('get'); return foundRow; }),
    patchAttempt: vi.fn(async (_id, body) => { calls.push(`patch:${body.question}`); return { saved: 1 as const }; }),
  };
  const draft = { ...initialAddDraft('2026-12-29'), question: 'second' };
  expect(await saveAddedQuestion('lost-1', draft, { kind: 'keep' }, false, depsWithFound)).toMatchObject({ ok: false, stage: 'text', answerLost: true });
  expect(await saveAddedQuestion('lost-1', draft, { kind: 'keep' }, false, depsWithFound, '未分类', { answerLost: true, serverExists: null })).toEqual({ ok: true, id: 'lost-1', skill: '口算', serverExists: true });
  expect(calls).toEqual(['post', 'get', 'patch:second']);
};

const checkLostMissing = async () => {
  const missingCalls: string[] = [];
  const depsMissing: AddDeps = {
    postAdded: vi.fn(async (body) => { missingCalls.push(`post:${body.question}`); return { id: body.id, saved: 1 as const, skill: '口算' }; }),
    putPhoto: vi.fn(async () => undefined),
    getAttempt: vi.fn(async () => { missingCalls.push('get'); throw new ApiError(404, { code: 'not_found' }); }),
    patchAttempt: vi.fn(async () => { missingCalls.push('patch'); return { saved: 1 as const }; }),
  };
  const draft = { ...initialAddDraft('2026-12-29'), question: 'second' };
  expect(await saveAddedQuestion('lost-2', draft, { kind: 'keep' }, false, depsMissing, '未分类', { answerLost: true, serverExists: null })).toEqual({ ok: true, id: 'lost-2', skill: '口算', serverExists: true });
  expect(missingCalls).toEqual(['get', 'post:second']);
};

describe('T157 review repair web unit tests', () => {
  it('names saved questions and mixed selections accurately while keeping mistakes-only text unchanged', { meta: { guards: ['R394.26'] } }, () => {
    const w1 = rowOf({ id: 'w1', skill: '加法', question: '2+3=' });
    const w2 = rowOf({ id: 'w2', skill: '减法', question: '5-2=' });
    const s1 = rowOf({ id: 's1', added: 'saved', skill: '加法', student: '', question: '6+7=' });
    const s2 = rowOf({ id: 's2', added: 'saved', skill: '减法', student: '', question: '9-4=' });
    expect(practiceForSelection([w1, w2])?.skill).toBe('选中错题综合练习');
    expect(practiceForSelection([s1, s2])?.skill).toBe('选中收藏的题综合练习');
    expect(practiceForSelection([w1, s2])?.skill).toBe('选中错题和收藏的题综合练习');
    expect(mistakesNote('zh', [{ question: '2+3=' }, { question: '5-2=' }])).toBe('根据刚才作业里的 2 道错题');
    expect(mistakesNote('zh', [{ question: '6+7=', saved: true }, { question: '9-4=', saved: true }])).toBe('根据选中的 2 道收藏的题');
    expect(mistakesNote('zh', [{ question: '2+3=' }, { question: '9-4=', saved: true }])).toBe('根据选中的 1 道错题和 1 道收藏的题');
    expect(renderToStaticMarkup(<PracticeSelection selected={[w1, w2]} valid clear={() => undefined} practise={() => undefined} />)).toContain('已选 2 道错题');
    expect(renderToStaticMarkup(<PracticeSelection selected={[s1, s2]} valid clear={() => undefined} practise={() => undefined} />)).toContain('已选 2 道收藏的题');
    expect(renderToStaticMarkup(<PracticeSelection selected={[w1, s2]} valid clear={() => undefined} practise={() => undefined} />)).toContain('已选 1 道错题和 1 道收藏的题');
  });

  it('turns network errors into 连不上，请再试一次。 in both add and edit forms', { meta: { guards: ['R394.27'] } }, async () => {
    const addDeps: AddDeps = {
      postAdded: vi.fn(async () => { throw new TypeError('Failed to fetch'); }),
      putPhoto: vi.fn(async () => undefined),
    };
    const addOut = await saveAddedQuestion('id-1', { ...initialAddDraft('2026-12-29'), question: '1+1=' }, { kind: 'keep' }, false, addDeps);
    expect(addOut).toMatchObject({ ok: false, message: '连不上，请再试一次。' });

    const editOut = await saveAttemptWithPhoto('a1', rowOf({}), { kind: 'keep' }, {
      patchAttempt: vi.fn(async () => { throw new TypeError('Failed to fetch'); }),
      putPhoto: vi.fn(async () => undefined),
      deletePhoto: vi.fn(async () => undefined),
    });
    expect(editOut).toEqual({ ok: false, stage: 'text', message: '连不上，请再试一次。' });
  });

  it('checks the server after a lost add answer and patches if stored or posts if missing', { meta: { guards: ['R394.28'] } }, async () => {
    await checkLostRetry();
    await checkLostMissing();
  });

  it('reports what is stored when cancelling after a lost answer', { meta: { guards: ['R394.29'] } }, async () => {
    expect(await cancelAfterLostAnswer('id-1', async () => rowOf({ question: 'first saved' }))).toEqual({ stored: true, message: '这道题已经保存了：「first saved」。' });
    expect(await cancelAfterLostAnswer('id-2', async () => { throw new ApiError(404, { code: 'not_found' }); })).toEqual({ stored: false, message: '这道题没有保存。' });
    expect(await cancelAfterLostAnswer('id-3', async () => { throw new TypeError('Failed to fetch'); })).toEqual({ stored: null, message: '没法确认这道题是否已保存，已刷新列表。' });
  });

  it('prevents Enter from submitting in topic search, picks a single hit, and resets page on subject change', { meta: { guards: ['R394.30'] } }, () => {
    const added: number[] = [];
    const prevent1 = vi.fn();
    handleTopicSearchEnter({ key: 'Enter', preventDefault: prevent1 }, [{ id: 7, topic: '凑十法' }], false, (t) => added.push(t.id));
    expect([prevent1.mock.calls.length, added]).toEqual([1, [7]]);
    const prevent2 = vi.fn();
    handleTopicSearchEnter({ key: 'Enter', preventDefault: prevent2 }, [{ id: 7, topic: 'a' }, { id: 8, topic: 'b' }], false, (t) => added.push(t.id));
    expect([prevent2.mock.calls.length, added]).toEqual([1, [7]]);
    const prevent3 = vi.fn();
    handleTopicSearchEnter({ key: 'Enter', nativeEvent: { isComposing: true }, preventDefault: prevent3 }, [{ id: 9, topic: 'c' }], false, (t) => added.push(t.id));
    expect([prevent3.mock.calls.length, added]).toEqual([0, [7]]);
    expect(topicPageNumber({ subject: 'math', number: 2 }, 'math')).toBe(2);
    expect(topicPageNumber({ subject: 'math', number: 2 }, 'english')).toBe(1);
  });
});

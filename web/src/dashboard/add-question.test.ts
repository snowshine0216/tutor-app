import { describe, expect, it, vi } from 'vitest';
import type { Photo } from '../photo';
import type { AttemptRow } from '../api';
import {
  initialAddDraft, isAddDirty, localToday, saveAddedQuestion, type AddDeps,
} from './add-question';
import { PHOTO_SAVE_ERROR } from './attempt-photo';
import { attemptFields, revealAddedParams, wouldHideAdded } from '../list/attempts';
import { practiceForSelection, toggleMistake } from './selection';

const samplePhoto: Photo = { base64: 'IMG', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,IMG' };
const makeDraft = (over = {}) => ({ ...initialAddDraft('2026-12-29'), question: '3 + 5 =', student: '9', correct: '8', ...over });

describe('T157 add-question helpers', () => {
  it('formats device local day and detects dirty drafts', () => {
    expect(localToday(new Date(2026, 0, 5))).toBe('2026-01-05');
    const clean = initialAddDraft('2026-12-29');
    expect(isAddDirty(clean, { kind: 'keep' })).toBe(false);
    expect(isAddDirty({ ...clean, question: '1+1' }, { kind: 'keep' })).toBe(true);
    expect(isAddDirty({ ...clean, topics: [{ id: 1, topic: '口算' }] }, { kind: 'keep' })).toBe(true);
    expect(isAddDirty(clean, { kind: 'replace', photo: samplePhoto })).toBe(true);
  });

  it('saves question and topics once, then photo; photo failure retries only photo', { meta: { guards: ['R394.11'] } }, async () => {
    const order: string[] = [];
    let photoCalls = 0;
    const deps: AddDeps = {
      postAdded: vi.fn(async (body) => { order.push(`post:${body.id}`); return { id: body.id, saved: 1 as const, skill: '口算' }; }),
      putPhoto: vi.fn(async (id) => {
        order.push(`photo:${id}`);
        photoCalls += 1;
        if (photoCalls === 1) throw new Error('503');
      }),
    };
    const draft = makeDraft({ topics: [{ id: 7, topic: '口算' }] });
    const first = await saveAddedQuestion('uuid-1', draft, { kind: 'replace', photo: samplePhoto }, false, deps);
    expect(first).toEqual({ ok: false, stage: 'photo', message: PHOTO_SAVE_ERROR, questionSaved: true, skill: '口算' });
    const second = await saveAddedQuestion('uuid-1', draft, { kind: 'replace', photo: samplePhoto }, true, deps, first.ok ? undefined : first.skill);
    expect(second).toEqual({ ok: true, id: 'uuid-1', skill: '口算' });
    expect(order).toEqual(['post:uuid-1', 'photo:uuid-1', 'photo:uuid-1']);
  });

  it('keeps questionSaved false on failed or lost POST so retry reuses the same id', { meta: { guards: ['R394.12'] } }, async () => {
    const ids: string[] = [];
    const deps: AddDeps = {
      postAdded: vi.fn(async (body) => {
        ids.push(body.id);
        if (ids.length === 1) throw new Error('network lost');
        return { id: body.id, saved: 1 as const, skill: '未分类' };
      }),
      putPhoto: vi.fn(async () => undefined),
    };
    const draft = makeDraft();
    const first = await saveAddedQuestion('same-uuid', draft, { kind: 'keep' }, false, deps);
    expect(first).toEqual({ ok: false, stage: 'text', message: 'network lost', questionSaved: false, answerLost: true, serverExists: null });
    const second = await saveAddedQuestion('same-uuid', draft, { kind: 'keep' }, false, deps);
    expect(second).toEqual({ ok: true, id: 'same-uuid', skill: '未分类' });
    expect(ids).toEqual(['same-uuid', 'same-uuid']);
  });
});

describe('T157 filters and worksheet selection', () => {
  it('offers 自己添加 and 只看收藏 filters and detects when current filters hide a new row', { meta: { guards: ['R394.13'] } }, () => {
    const fields = attemptFields([]);
    const source = fields.find((f) => f.key === 'source');
    const result = fields.find((f) => f.key === 'result');
    expect(source?.type === 'select' && source.options).toContainEqual(['added', '自己添加']);
    expect(result?.type === 'select' && result.options).toContainEqual(['saved', '只看收藏']);
    const saved = { kind: 'saved' as const, subject: 'math' as const, day: '2026-12-29', skill: '口算', question: '3+5=', topics: [2] };
    expect(wouldHideAdded({}, saved)).toBe(true);
    expect(wouldHideAdded({ result: 'all' }, saved)).toBe(false);
    expect(wouldHideAdded({ result: 'saved', source: 'added' }, saved)).toBe(false);
    expect(wouldHideAdded({ result: 'saved', source: 'practice' }, saved)).toBe(true);
    expect(wouldHideAdded({ result: 'all', knowledgeId: '9' }, saved)).toBe(true);
    expect(wouldHideAdded({ result: 'all', knowledgeId: '2' }, saved)).toBe(false);
    expect(revealAddedParams(saved)).toEqual({ result: 'saved' });
  });

  it('lets saved questions be selected with wrong ones for a worksheet and marks them saved', { meta: { guards: ['R394.14'] } }, () => {
    const wrong: AttemptRow = { id: 'w1', ts: 1, day: '2026-12-29', source: 'homework', subject: 'math', skill: '加法', question: '8+5=', student: '12', correct: '13', right: false, err: 'careless' };
    const saved: AttemptRow = { id: 's1', ts: 2, day: '2026-12-29', source: 'practice', added: 'saved', subject: 'math', skill: '加法', question: '6+7=', student: '', correct: '13', right: false, err: '' };
    const selected = toggleMistake(toggleMistake([], wrong), saved);
    expect(selected.map((r) => r.id)).toEqual(['w1', 's1']);
    expect(practiceForSelection(selected)).toMatchObject({
      subject: 'math',
      attemptIds: ['w1', 's1'],
      mistakes: [
        { question: '8+5=', student: '12', correct: '13' },
        { question: '6+7=', student: '', correct: '13', saved: true },
      ],
    });
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AttemptRow } from '../api';
import { KeepProvider } from '../keep';
import { applyWorksheetUploads, type WorksheetDraft } from '../knowledge/worksheet-photos';
import { DashboardDraftGuard } from './DashboardDraftGuard';
import { newQuestionId } from './add-question';
import { handlePickedFile } from './AttemptPhotoField';
import { applyAddCancelCheck, applyAddPhotoEvent, applyEditPhotoEvent } from './draft-save';
import { freshAddKept, freshEditKept, hasUnsavedDashboardDraft } from './draft-store';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const rowOf = (id: string, question: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'practice', subject: 'math', skill: '口算',
  question, student: '3', correct: '2', right: false, err: 'careless',
});

const draftOf = (draftId: string): WorksheetDraft => ({
  draftId, selected: [rowOf('r1', '1+1=')], count: 6, difficulty: 'progressive', requirements: '保留',
  options: { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true },
  tickedUrls: [], uploads: [],
});

const withNoRandomUuid = (fn: () => void) => {
  const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try { fn(); }
  finally {
    if (origDesc) Object.defineProperty(globalThis, 'crypto', origDesc);
  }
};

const checkLateCancelAndPhoto = async () => {
  const sub = { ...freshAddKept(true), answerLost: true, checking: true, draft: { ...freshAddKept(true).draft, question: '第一版' } };
  const closed = { ...sub, open: false }, otherId = { ...sub, id: 'other-id' }, changed = { ...sub, draft: { ...sub.draft, question: '第二版' } };
  expect([freshAddKept(true).checking, applyAddCancelCheck(closed, sub), applyAddCancelCheck(otherId, sub), applyAddCancelCheck(changed, sub)])
    .toEqual([false, { next: closed, closed: false }, { next: otherId, closed: false }, { next: { ...changed, checking: false }, closed: false }]);
  expect(applyAddCancelCheck(sub, sub)).toMatchObject({ closed: true, next: { open: false, checking: false } });
  const editA = freshEditKept(rowOf('e1', '第一题')), editB = freshEditKept(rowOf('e2', '第二题'));
  expect([applyAddPhotoEvent(closed, sub.id, (p) => ({ ...p, photoError: '坏' })), applyAddPhotoEvent(otherId, sub.id, (p) => ({ ...p, photoError: '坏' })),
    applyEditPhotoEvent(null, 'e1', (p) => ({ ...p, photoError: '坏' })), applyEditPhotoEvent(editB, 'e1', (p) => ({ ...p, photoError: '坏' })),
    applyEditPhotoEvent(editA, 'e1', (p) => ({ ...p, photoError: '好' }))?.photoError]).toEqual([closed, otherId, null, editB, '好']);
};

const checkPhotoReadAndWorksheetUpload = async () => {
  let finishShrink: (p: { base64: string; mime: string; dataUrl: string }) => void = () => undefined;
  const shrink = () => new Promise<{ base64: string; mime: string; dataUrl: string }>((r) => { finishShrink = r; });
  const seen: string[] = [];
  const reading = handlePickedFile(new File(['x'], 'a.png', { type: 'image/png' }), 'e1',
    (_ev, id) => { seen.push(`change:${id}`); }, (_m, id) => { seen.push(`err:${id}`); }, (r, id) => { seen.push(`read:${r}:${id}`); }, shrink);
  finishShrink({ base64: 'AAA', mime: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,AAA' });
  await reading;
  expect(seen).toEqual(['read:true:e1', 'read:false:e1', 'err:e1', 'change:e1']);
  const wsA = draftOf('ws-a'), wsB = draftOf('ws-b');
  const up = [{ id: 'u1', dataUrl: 'data:image/jpeg;base64,1', base64: '1' }];
  expect([applyWorksheetUploads(null, 'ws-a', up), applyWorksheetUploads(wsB, 'ws-a', up), applyWorksheetUploads(wsA, 'ws-a', up)])
    .toEqual([{ next: null, applied: false }, { next: wsB, applied: false }, { next: { ...wsA, uploads: up }, applied: true }]);
};

describe('T157 third repair round unit tests', () => {
  it('renders DashboardDraftGuard and creates server-valid ids when crypto.randomUUID is missing', { meta: { guards: ['R394.37'] } }, () => {
    const spy = vi.spyOn(Math, 'random');
    withNoRandomUuid(() => {
      const html = renderToStaticMarkup(<KeepProvider><DashboardDraftGuard /></KeepProvider>);
      expect(html).toBe('');
      expect(hasUnsavedDashboardDraft({})).toBe(false);
      expect(spy).not.toHaveBeenCalled();

      const id = newQuestionId();
      expect(id).toMatch(UUID_RE);
      expect(freshAddKept(true).id).toMatch(UUID_RE);
    });
    spy.mockRestore();
  });

  it('drops late cancel-check, photo-read and worksheet-upload results that belong to another or changed form', { meta: { guards: ['R394.39'] } }, async () => {
    await checkLateCancelAndPhoto();
    await checkPhotoReadAndWorksheetUpload();
  });
});

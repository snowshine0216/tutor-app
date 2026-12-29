import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import {
  hasEmbeddedImage, removeIdsFromDraft, shouldClearDraft, type WorksheetDraft,
} from './worksheet-photos';

const row = (id: string, question: string, url?: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'homework', subject: 'math', skill: '加法',
  question, student: '1', correct: '2', right: false, err: 'careless', ...(url ? { photo: { url } } : {}),
});

const draftOf = (over: Partial<WorksheetDraft> = {}): WorksheetDraft => ({
  draftId: 'draft-1',
  selected: [row('a1', 'q1', '/api/photos/p1.jpg'), row('a2', 'q2', '/api/photos/p1.jpg'), row('a3', 'q3', '/api/photos/p3.jpg')],
  count: 8, difficulty: 'challenge', requirements: '保留要求',
  options: { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true },
  tickedUrls: ['/api/photos/p1.jpg', '/api/photos/p3.jpg'],
  uploads: [{ id: 'u1', dataUrl: 'data:image/jpeg;base64,UPDATA', base64: 'UPDATA' }],
  ...over,
});

describe('T158 second repair round unit tests', () => {
  it('clears worksheet draft only when a worksheet made from this exact draft completes', { meta: { guards: ['R395.24'] } }, () => {
    const draft = draftOf();
    expect(shouldClearDraft(draft, undefined)).toBe(false);
    expect(shouldClearDraft(draft, 'other-draft')).toBe(false);
    expect(shouldClearDraft(draft, 'draft-1')).toBe(true);
    expect(shouldClearDraft(null, 'draft-1')).toBe(false);
  });

  it('drops deleted questions and orphan ticks from draft while keeping shared pages, uploads and wishes', { meta: { guards: ['R395.25'] } }, () => {
    const draft = draftOf();
    const afterFirst = removeIdsFromDraft(draft, new Set(['a1', 'a3']));
    expect(afterFirst.selected.map((r) => r.id)).toEqual(['a2']);
    expect(afterFirst.tickedUrls).toEqual(['/api/photos/p1.jpg']);
    expect(afterFirst.uploads).toEqual(draft.uploads);
    expect(afterFirst.requirements).toBe('保留要求');

    const afterSecond = removeIdsFromDraft(afterFirst, new Set(['a2']));
    expect(afterSecond.selected).toEqual([]);
    expect(afterSecond.tickedUrls).toEqual([]);
    expect(afterSecond.uploads).toEqual(draft.uploads);
    expect(afterSecond.requirements).toBe('保留要求');
  });

  it('detects both data URLs and raw base64 image payloads in navigation state', { meta: { guards: ['R395.27'] } }, () => {
    const raw = 'A'.repeat(240);
    expect(hasEmbeddedImage({ subject: 'math', photoToken: 'tok-1' })).toBe(false);
    expect(hasEmbeddedImage({ subject: 'math', photos: [{ image: 'data:image/jpeg;base64,abc' }] })).toBe(true);
    expect(hasEmbeddedImage({ subject: 'math', photos: [{ image: raw }] })).toBe(true);
    expect(hasEmbeddedImage({ subject: 'math', note: raw.slice(0, 64) }, [raw])).toBe(true);
  });
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import { KeepProvider } from '../keep';
import {
  hasEmbeddedImage, removeIdsFromDraft, shouldClearDraft, type WorksheetDraft,
} from './worksheet-photos';
import { WorksheetOptions } from './WorksheetOptions';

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

  it('keeps the worksheet draft when any field changed while generation was in flight', { meta: { guards: ['R395.28'] } }, () => {
    const sent = draftOf();
    expect(shouldClearDraft(draftOf(), sent)).toBe(true);
    const changed: WorksheetDraft[] = [
      draftOf({ requirements: '新要求' }),
      draftOf({ difficulty: 'basic' }),
      draftOf({ count: 10 }),
      draftOf({ options: { ...sent.options, includeHints: false } }),
      draftOf({ tickedUrls: ['/api/photos/p1.jpg'] }),
      draftOf({ uploads: [...sent.uploads, { id: 'u2', dataUrl: 'data:image/jpeg;base64,B', base64: 'B' }] }),
      draftOf({ selected: sent.selected.slice(1) }),
    ];
    for (const cur of changed) expect(shouldClearDraft(cur, sent)).toBe(false);
  });

  it('explains when all chosen questions were deleted while keeping the form visible', { meta: { guards: ['R395.29'] } }, () => {
    const html = renderToStaticMarkup(
      createElement(MemoryRouter, null,
        createElement(KeepProvider, null,
          createElement(WorksheetOptions, { mistakes: [], close: () => undefined }),
        ),
      ),
    );
    expect(html).toContain('选中的题目已被删除');
    expect(html).not.toContain('请选择同一科目的知识点。');
    expect(html).toContain('其他出题要求');
    expect(html).toMatch(/<button class="btn pri" disabled=""[^>]*>生成练习单<\/button>/);
  });
});

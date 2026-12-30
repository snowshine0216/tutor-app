import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import {
  addUploadFiles, buildPracticePhotos, groupSavedPhotos, nextTickedUrl, photoFileOf, pruneTickedUrls,
  uploadSummaryMessage,
} from './worksheet-photos';

const row = (id: string, question: string, url?: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-29', source: 'homework', subject: 'math', skill: '加法',
  question, student: '1', correct: '2', right: false, err: 'careless', ...(url ? { photo: { url } } : {}),
});

describe('T158 review repair web unit tests', () => {
  it('reads all picked files, keeps good ones up to free places, and reports broken and over-6 counts', { meta: { guards: ['R395.22'] } }, async () => {
    const good1 = new File(['g1'], 'g1.jpg', { type: 'image/jpeg' });
    const good2 = new File(['g2'], 'g2.jpg', { type: 'image/jpeg' });
    const good3 = new File(['g3'], 'g3.jpg', { type: 'image/jpeg' });
    const bad = new File(['bad'], 'bad.jpg', { type: 'image/jpeg' });
    let n = 0;
    const shrink = async (f: File) => {
      if (f === bad) throw new Error('corrupt');
      return { base64: `b${++n}`, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,b${n}` };
    };
    const res = await addUploadFiles([bad, good1, good2, good3], 2, shrink, () => `u-${n}`);
    expect(res.added.map((a) => a.base64)).toEqual(['b1', 'b2']);
    expect([res.brokenCount, res.overLimitCount, res.failed, res.hitLimit]).toEqual([1, 1, true, true]);
    expect(uploadSummaryMessage(res)).toBe('有 1 张打不开，1 张超过 6 张，没有加入。');
    expect(uploadSummaryMessage({ brokenCount: 1, overLimitCount: 0 })).toBe('有 1 张打不开，没有加入。');
    expect(uploadSummaryMessage({ brokenCount: 0, overLimitCount: 1 })).toBe('有 1 张超过 6 张，没有加入。');
    expect(uploadSummaryMessage({ brokenCount: 0, overLimitCount: 0 })).toBe('');
  });

  it('refuses ticking past 6 total photos and unticks replaced photo URLs', { meta: { guards: ['R395.23'] } }, () => {
    const six = ['/api/photos/1.jpg', '/api/photos/2.jpg', '/api/photos/3.jpg', '/api/photos/4.jpg', '/api/photos/5.jpg'];
    expect(nextTickedUrl(six, '/api/photos/6.jpg', 1)).toEqual(six);
    expect(nextTickedUrl(six, '/api/photos/1.jpg', 1)).toEqual(six.slice(1));
    expect(pruneTickedUrls(['/api/photos/old.jpg', '/api/photos/keep.jpg'], [{ url: '/api/photos/keep.jpg', attemptId: 'a1', labels: ['q'] }, { url: '/api/photos/new.jpg', attemptId: 'a2', labels: ['q2'] }])).toEqual(['/api/photos/keep.jpg']);
    expect(photoFileOf('/api/photos/abc123.jpg')).toBe('abc123.jpg');
    const groups = groupSavedPhotos([row('a1', 'q1', '/api/photos/p1.jpg'), row('a2', 'q2', '/api/photos/p1.jpg')]);
    expect(buildPracticePhotos(groups, ['/api/photos/p1.jpg'], [])).toEqual([{ file: 'p1.jpg' }]);
  });
});

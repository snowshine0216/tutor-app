import { describe, expect, it } from 'vitest';
import { makeDictationApp } from './dictation-test-helpers';

const BAD_REPORTS: unknown[] = [
  {},
  { reason: 'unknown', holdMs: 500, samples: 0, audio: 'running' },
  { reason: 'no_sound', holdMs: -1, samples: 0, audio: 'running' },
  { reason: 'no_sound', holdMs: 120_001, samples: 0, audio: 'running' },
  { reason: 'no_sound', holdMs: 12.5, samples: 0, audio: 'running' },
  { reason: 'no_sound', holdMs: 500, samples: -1, audio: 'running' },
  { reason: 'no_sound', holdMs: 500, samples: 2_000_001, audio: 'running' },
  { reason: 'no_sound', holdMs: 500, samples: 0, audio: 'weird' },
  { reason: 'no_sound', holdMs: 500, samples: 0, audio: 'running', text: 'secret' },
  { reason: 'no_sound', holdMs: 500, samples: 0, audio: 'running', audioData: 'AAAA' },
];

const reportLines = (chunks: string[]) =>
  chunks.join('').trim().split('\n').filter((l) => l.includes('talk_mic_report'));

describe('POST /api/talk/mic-report (T189)', () => {
  it('writes one structured log line without touching the database', async () => {
    const logChunks: string[] = [];
    const h = await makeDictationApp({ logChunks });
    try {
      const before = h.db.prepare('SELECT COUNT(*) AS n FROM usage').get() as { n: number };
      const payload = { reason: 'no_sound', holdMs: 1250, samples: 0, audio: 'suspended' };
      const res = await h.app.inject({ method: 'POST', url: '/api/talk/mic-report', payload });
      expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
      expect((h.db.prepare('SELECT COUNT(*) AS n FROM usage').get() as { n: number }).n).toBe(before.n);
      const lines = reportLines(logChunks);
      expect(lines).toHaveLength(1);
      expect(JSON.parse(lines[0])).toMatchObject({ msg: 'talk_mic_report', ...payload });
    } finally { await h.close(); }
  });

  it('rejects invalid reasons, negative/float/oversized numbers, bad audio states and extra fields with 400', async () => {
    const h = await makeDictationApp({});
    try {
      for (const payload of BAD_REPORTS) {
        const res = await h.app.inject({ method: 'POST', url: '/api/talk/mic-report', payload: payload as Record<string, unknown> });
        expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      }
    } finally { await h.close(); }
  });
});

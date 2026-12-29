import { rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildServer } from '../server';
import { openDb } from '../store/db';
import { testConfig } from '../test-config';

const withApp = async (fn: (app: Awaited<ReturnType<typeof buildServer>>) => Promise<void>) => {
  const db = openDb(':memory:');
  const config = testConfig({});
  const app = await buildServer({
    db, config, pickBrain: () => ({ missing: 'X' }), brainFor: () => ({ missing: 'X' }),
  });
  try { await fn(app); } finally { await app.close(); db.close(); rmSync(config.dataDir, { recursive: true, force: true }); }
};

const runStaleAndNoteOther = async (app: Awaited<ReturnType<typeof buildServer>>) => {
  const created = (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { title: 'x', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: '2026-12-28' },
  })).json() as { id: string };
  await app.inject({
    method: 'PUT', url: `/api/tasks/${created.id}/days/2026-12-28`,
    payload: { done: true, note: '晴天\n\n小猫', writer: 'w1', seq: 2, baseNote: '' },
  });
  const stale = (await app.inject({
    method: 'PUT', url: `/api/tasks/${created.id}/days/2026-12-28`,
    payload: { done: false, minutes: 15, note: '二号', writer: 'w1', seq: 2, baseNote: '' },
  })).json();
  const contained = (await app.inject({
    method: 'PUT', url: `/api/tasks/${created.id}/days/2026-12-28`,
    payload: { note: '晴天', writer: 'w2', seq: 1, baseNote: '' },
  })).json();
  return { stale, contained };
};

const checkOwnNotes = async (app: Awaited<ReturnType<typeof buildServer>>) => {
  const created = (await app.inject({
    method: 'POST', url: '/api/tasks',
    payload: { title: 'x', subject: 'math', detail: '', repeat: 'none', weekdays: [], startDay: '2026-12-28' },
  })).json() as { id: string };
  const url = `/api/tasks/${created.id}/days/2026-12-28`;
  const tooMany = await app.inject({ method: 'PUT', url, payload: { note: 'a', writer: 'w1', seq: 1, baseNote: '', ownNotes: ['1', '2', '3', '4', '5', '6'] } });
  const tooLong = await app.inject({ method: 'PUT', url, payload: { note: 'a', writer: 'w1', seq: 1, baseNote: '', ownNotes: ['字'.repeat(1001)] } });
  expect([tooMany.statusCode, tooLong.statusCode]).toEqual([400, 400]);
  await app.inject({ method: 'PUT', url, payload: { note: '我做了十题', writer: 'w1', seq: 1, baseNote: '' } });
  // Same writer WITHOUT ownNotes must merge (copied tab cannot claim ownership).
  const copied = (await app.inject({ method: 'PUT', url, payload: { note: '另一句', writer: 'w1', seq: 2, baseNote: '' } })).json();
  expect(copied).toMatchObject({ noteMerged: true, noteOther: '我做了十题' });
  const replaced = (await app.inject({ method: 'PUT', url, payload: { note: '我做了九题', writer: 'w1', seq: 3, baseNote: '', ownNotes: [copied.note] } })).json();
  expect(replaced).toMatchObject({ note: '我做了九题' });
  expect(replaced.noteMerged).toBeUndefined();
};

describe('T162 backend stale list and noteOther', () => {
  it('reports stale fields and noteOther including containment merges', { meta: { guards: ['R397.17'] } }, () => withApp(async (app) => {
    const { stale, contained } = await runStaleAndNoteOther(app);
    expect(stale).toMatchObject({ done: true, minutes: 15, note: '晴天\n\n小猫', stale: ['done', 'note'] });
    expect(contained).toMatchObject({ note: '晴天\n\n小猫', noteMerged: true, noteOther: '晴天\n\n小猫' });
  }));

  it('validates ownNotes schema limits and replaces only baseNote or listed ownNotes', () => withApp(checkOwnNotes));
});

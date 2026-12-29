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
  try { await fn(app); } finally {
    await app.close();
    db.close();
    rmSync(config.dataDir, { recursive: true, force: true });
  }
};

const put = (app: Awaited<ReturnType<typeof buildServer>>, day: string, payload: unknown) =>
  app.inject({ method: 'PUT', url: `/api/diary/${day}`, payload: payload as never });

describe('T164 diary merge other field (B4)', () => {
  it('returns the exact stored text before the write as other on every merge including containment', { meta: { guards: ['R392.26'] } }, () => withApp(async (app) => {
    await put(app, '2026-12-28', { text: '晴天\n\n小猫', base: 0, writer: 'a', seq: 1 });
    const contained = await put(app, '2026-12-28', { text: '晴天', base: 0, writer: 'b', seq: 1 });
    expect(contained.statusCode).toBe(200);
    expect(contained.json()).toEqual({
      day: '2026-12-28', text: '晴天\n\n小猫', version: 2, merged: true, other: '晴天\n\n小猫',
    });

    const superset = await put(app, '2026-12-28', { text: '前面\n晴天\n\n小猫\n后面', base: 0, writer: 'c', seq: 1 });
    expect(superset.json()).toEqual({
      day: '2026-12-28', text: '前面\n晴天\n\n小猫\n后面', version: 3, merged: true, other: '晴天\n\n小猫',
    });

    const disjoint = await put(app, '2026-12-28', { text: '另一段', base: 0, writer: 'd', seq: 1 });
    expect(disjoint.json()).toEqual({
      day: '2026-12-28', text: '另一段\n\n前面\n晴天\n\n小猫\n后面', version: 4, merged: true, other: '前面\n晴天\n\n小猫\n后面',
    });
  }));
});

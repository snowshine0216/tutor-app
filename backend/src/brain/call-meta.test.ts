import { describe, expect, it } from 'vitest';
import { callOnce, type BrainDeps } from './call';
import type { UsageRow } from '../usage/ledger';
import { fakeProvider } from './fake';

const depsFor = (provider: BrainDeps['provider'], privateText?: boolean) => {
  const rows: UsageRow[] = [];
  const deps: BrainDeps = { provider, effort: 'off', record: r => rows.push(r), now: () => new Date(1000), privateText };
  return { deps, rows };
};

describe('CallMeta worksheetId', () => {
  it('stores worksheetId on non-private success and failure calls', async () => {
    const ok = depsFor(fakeProvider(['ok-reply']));
    await callOnce(ok.deps, { prompt: 'hi' }, { purpose: 'teach-read', ref: 'sess-1', worksheetId: 'ws-1' }, t => t);
    expect(ok.rows[0]?.meta).toMatchObject({ worksheetId: 'ws-1', prompt: 'hi', reply: 'ok-reply' });

    const fail = depsFor({ id: 'qwen', model: 'qwen3.8-flash', complete: async () => { throw new Error('boom'); } });
    await expect(callOnce(fail.deps, { prompt: 'hi' }, { purpose: 'teach-read', ref: 'sess-1', worksheetId: 'ws-1' }, t => t)).rejects.toThrow();
    expect(fail.rows[0]?.meta).toMatchObject({ worksheetId: 'ws-1', prompt: 'hi' });
  });

  it('never stores worksheetId or text on private calls', async () => {
    const ok = depsFor(fakeProvider(['secret-reply']), true);
    await callOnce(ok.deps, { prompt: 'secret' }, { purpose: 'dictation-fix', ref: 'd-1', worksheetId: 'ws-1' }, t => t);
    expect(ok.rows[0]?.meta).toMatchObject({ private: true });
    expect(ok.rows[0]?.meta).not.toHaveProperty('worksheetId');

    const fail = depsFor({ id: 'qwen', model: 'qwen3.8-flash', complete: async () => { throw new Error('secret-err'); } }, true);
    await expect(callOnce(fail.deps, { prompt: 'secret' }, { purpose: 'dictation-fix', ref: 'd-1', worksheetId: 'ws-1' }, t => t)).rejects.toThrow();
    expect(fail.rows[0]?.meta).toMatchObject({ private: true });
    expect(fail.rows[0]?.meta).not.toHaveProperty('worksheetId');
  });
});

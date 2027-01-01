import { describe, expect, it } from 'vitest';
import { checkServers, fakeInstanceProblem } from './identity';
import { SEED_CHILD } from './seed';

// T57 (P1–P2 review: Claude #4, Codex #1): with QA_REUSE=1 Playwright accepts any healthy server, so the journeys
// could grade through paid models and write into her history. Before any journey runs, the server must be the seeded
// fake instance, and never the family app's port.
describe('fakeInstanceProblem', () => {
  const seeded = { settings: { childName: SEED_CHILD } };

  it('accepts the seeded fake instance', () => expect(fakeInstanceProblem(8788, seeded)).toBeNull());

  it('refuses a server whose child is not the synthetic seed (her app)', { meta: { guards: ['R39.1'] } }, () => {
    expect(fakeInstanceProblem(9123, { settings: { childName: '小雪' } })).toMatch(/not the synthetic seed/);
  });

  it('refuses a reply with no settings at all', () => {
    expect(fakeInstanceProblem(9123, { ok: true })).toMatch(/not the synthetic seed/);
    expect(fakeInstanceProblem(9123, null)).toMatch(/not the synthetic seed/);
  });

  it('refuses the family app port 8787 even if it looks seeded', () => {
    expect(fakeInstanceProblem(8787, seeded)).toMatch(/8787/);
  });
});

describe('checkServers', () => {
  const seeded = { settings: { childName: SEED_CHILD } };

  it('asks every worker server and refuses the run when any one is not the seeded fake instance', { meta: { guards: ['R423.4'] } }, async () => {
    const asked: number[] = [];
    const ok = await checkServers([8830, 8831, 8832], async (port) => { asked.push(port); return seeded; });
    expect(ok).toEqual([]);
    expect(asked).toEqual([8830, 8831, 8832]);

    const bad = await checkServers([8830, 8831, 8832], async (port) => (port === 8831 ? { settings: { childName: '小雪' } } : seeded));
    expect(bad).toEqual([expect.stringMatching(/8831.*not the synthetic seed/)]);

    const down = await checkServers([8830, 8831], async (port) => { if (port === 8830) throw new Error('ECONNREFUSED'); return seeded; });
    expect(down).toEqual([expect.stringMatching(/8830.*not the synthetic seed/)]);

    expect(await checkServers([8787], async () => seeded)).toEqual([expect.stringMatching(/8787/)]);
    expect(await checkServers([], async () => seeded)).toEqual([expect.stringMatching(/no server ports/)]);
  });
});

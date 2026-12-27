import { describe, it, expect } from 'vitest';
import { resolveProfile } from '@tutor/shared';
import { runLab, type LabDeps } from './run';
import { fakeProvider } from '../brain/fake';
import type { UsageRow } from '../usage/ledger';
import type { BrainChoice } from '../brain/defaults';

const reply = (answer: string) => JSON.stringify({ subject: 'math', title: '加法', items: [
  { n: 1, question: '8 + 5 =', student_answer: answer, read_confidence: 0.9, correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } },
] });

const deps = (byProvider: Record<string, ReturnType<typeof fakeProvider> | null>) => {
  const rows: UsageRow[] = [];
  const d: LabDeps = {
    pick: (c: BrainChoice) => {
      const p = byProvider[c.provider];
      return p ? { provider: p, effort: c.effort } : { missing: 'DASHSCOPE_API_KEY' };
    },
    record: (r) => { rows.push(r); },
    now: () => new Date('2026-12-12T02:00:00Z'),
    profile: resolveProfile(),
  };
  return { d, rows };
};
const input = (choices: BrainChoice[]) => ({ runId: 'run-1', image: { mime: 'image/jpeg', base64: 'AAA' }, subject: 'auto' as const, choices });

describe('runLab', () => {
  it('runs every choice and returns one column each, in order, with verified items and usage', async () => {
    const { d, rows } = deps({ deepseek: fakeProvider([reply('12')]), qwen: fakeProvider([reply('13')], 'qwen3.8-flash') });
    const cols = await runLab(d, input([{ provider: 'deepseek', effort: 'off' }, { provider: 'qwen', effort: 'low' }]));
    expect(cols.map((c) => [c.provider, c.model, c.effort, c.ok])).toEqual([
      ['deepseek', 'deepseek-flash', 'off', true], ['qwen', 'qwen3.8-flash', 'low', true],
    ]);
    expect(cols[0]).toMatchObject({ items: [{ student_answer: '12', is_correct: false, verified: true }], inputTokens: 1000, outputTokens: 500, latencyMs: 1234, currency: 'USD' });
    expect(cols[0].cost).toBeCloseTo((1000 * 0.15 + 500 * 0.6) / 1e6, 10);
    expect(rows.map((r) => [r.purpose, r.ref, r.effort])).toEqual([['lab', 'run-1', 'off'], ['lab', 'run-1', 'low']]);
  });
  it('runs the choices in parallel', async () => {
    let started = 0;
    const startedAtReply: number[] = []; // how many calls had begun when each one replied
    const gated = (model: string) => {
      const fake = fakeProvider([reply('13')], model);
      return { ...fake, complete: async (req: Parameters<typeof fake.complete>[0]) => {
        started += 1;
        await new Promise((r) => setImmediate(r)); // lets every concurrent call begin; a sequential one cannot
        startedAtReply.push(started);
        return fake.complete(req);
      } };
    };
    const { d } = deps({ deepseek: gated('deepseek-flash'), qwen: gated('qwen3.8-flash') });
    await runLab(d, input([{ provider: 'deepseek', effort: 'off' }, { provider: 'qwen', effort: 'off' }]));
    expect(startedAtReply, 'both calls must start before either replies').toEqual([2, 2]);
  });
  it('a missing key fails only its own column, naming the variable', async () => {
    const { d } = deps({ deepseek: fakeProvider([reply('13')]), qwen: null });
    const cols = await runLab(d, input([{ provider: 'deepseek', effort: 'off' }, { provider: 'qwen', effort: 'off' }]));
    expect(cols[0].ok).toBe(true);
    expect(cols[1]).toMatchObject({ ok: false, code: 'provider_unavailable', missing: 'DASHSCOPE_API_KEY', cost: 0 });
  });
  it('a malformed reply fails its column but still reports what both attempts cost', async () => {
    const { d } = deps({ deepseek: fakeProvider(['x', 'y']) });
    const [col] = await runLab(d, input([{ provider: 'deepseek', effort: 'off' }]));
    expect(col).toMatchObject({ ok: false, code: 'bad_reply', inputTokens: 2000, latencyMs: 2468 });
  });
});

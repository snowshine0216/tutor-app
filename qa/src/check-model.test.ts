import { describe, expect, it } from 'vitest';
import { freshnessProblems, measureModels, type EvaluatePlan, type ModelDecl } from './check-model';
import type { Obligation } from './check-obligations';

const bytes = (s: string) => new TextEncoder().encode(s);
const REVIEWED_TEXT = 'export const transitionRelay = 1;';
const models = (reviewedText: string): Record<string, ModelDecl> => ({
  'voice-relay-model': {
    id: 'voice-relay-model', events: ['cancel', 'open'], files: ['backend/src/voice/relay-state.ts'],
    reviewed: {
      revision: 'abc', events: ['cancel', 'open'],
      files: { 'backend/src/voice/relay-state.ts': measureModels({ x: { id: 'x', events: [], files: ['f'] } }, () => bytes(reviewedText)).x!.files.f! },
    },
  },
});
const obligations: Obligation[] = [{ id: 'voice-relay-model', rule: 'model.freshness', class: 'model', capability: 'voice.relay' }];
// The pinned runner's own evaluator, imported rather than copied.
const evaluate = async (): Promise<EvaluatePlan> =>
  ((await import(new URL('../vendor/trust-loop/rules.mjs', import.meta.url).href)) as { evaluatePlan: EvaluatePlan }).evaluatePlan;
const problemsFor = async (reviewed: string, current: string) => {
  const m = models(reviewed);
  return freshnessProblems(obligations, m, measureModels(m, () => bytes(current)), await evaluate());
};

describe('freshnessProblems', () => {
  it('passes when the model file digest equals the reviewed digest', async () => {
    expect(await problemsFor(REVIEWED_TEXT, REVIEWED_TEXT)).toEqual([]);
  });

  it('reports a changed relay-state.ts digest without a refreshed review', async () => {
    const [problem] = await problemsFor(REVIEWED_TEXT, `${REVIEWED_TEXT}\n// edit`);
    expect(problem).toMatch(/model voice-relay-model freshness: drift: backend\/src\/voice\/relay-state\.ts changed since reviewed revision abc/);
  });

  it('reports drift in the event inventory', async () => {
    const m = models(REVIEWED_TEXT);
    const current = measureModels({ ...m, 'voice-relay-model': { ...m['voice-relay-model']!, events: ['cancel', 'open', 'extra'] } }, () => bytes(REVIEWED_TEXT));
    expect((freshnessProblems(obligations, m, current, await evaluate()))[0]).toMatch(/events .* differ from reviewed/);
  });

  it('reports a model with no reviewed record', async () => {
    const m = { 'voice-relay-model': { ...models('a')['voice-relay-model']!, reviewed: undefined } };
    const out = freshnessProblems(obligations, m, measureModels(m, () => bytes('a')), await evaluate());
    expect(out[0]).toMatch(/no reviewed correspondence record/);
  });

  it('has nothing to evaluate without a freshness obligation', async () => {
    expect(freshnessProblems([], {}, {}, await evaluate())).toEqual([]);
  });
});

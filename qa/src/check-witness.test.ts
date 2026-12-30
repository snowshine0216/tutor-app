import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCheckEnvelopes, evidenceInputFor, type CheckClass, type PlanView, type TutorRunInput } from './check-evidence';
import { clean, DEMANDS, ob, validateRunEvidence, validRun, WITNESSES } from './check-fixture';
import { deepDemands, witnessFileProblems, type AdapterView } from './check-witness';

const PARSER_PROPERTY = 'parseGrade accepts a good reply';
const CALC_PROPERTY = 'B15 seeded calculator overrides incorrect model verdicts';
const withDemands = (...caps: [string, CheckClass][]) => caps.map(([capability, cls]) => ({ capability, cls, dirs: ['backend/src/brain', 'shared/src'] }));

describe('deep witnesses are judged per capability and class', () => {
  it('keeps the parser property gap when a combined change has a calculator property witness', { meta: { guards: ['R165.1'] } }, () => {
    const calculator = [ob('shared.verify.calculator', 'property', 'shared.verify', [CALC_PROPERTY])];
    const verdict = clean(['unit', 'property'], { demands: withDemands(['brain.parse', 'property'], ['shared.verify', 'property']) }, validRun(), calculator);
    expect(verdict.unproven).toEqual(['no named property witness for brain.parse']);
    expect(verdict.completed).toEqual(['unit']);
    expect(verdict.state).toBe('UNPROVEN');
  });

  it('keeps a witnessed property UNPROVEN: native rows carry no executed case count the pinned runner requires', { meta: { guards: ['R169.1', 'R172.1'] } }, () => {
    const verdict = clean(['property'], { demands: [DEMANDS[0]!] }, validRun(), WITNESSES.slice(0, 1));
    expect([verdict.launched, verdict.completed, verdict.unprovenClasses]).toEqual([['property'], [], ['property']]);
    expect(verdict.unproven).toEqual(['property witnesses report no executed cases count (native test rows carry none); the pinned runner requires a positive count']);
    expect(verdict.state).toBe('UNPROVEN');
  });

  it('completes property once every demanding capability cites a witness', () => {
    const both = [...WITNESSES.slice(0, 1), ob('parse.prop', 'property', 'brain.parse', [PARSER_PROPERTY])];
    const verdict = clean(['property'], { demands: withDemands(['brain.parse', 'property'], ['shared.verify', 'property']) }, validRun(), both);
    expect([verdict.unproven.length, verdict.completed, verdict.unprovenClasses]).toEqual([1, [], ['property']]);
    expect(verdict.unproven[0]).toMatch(/property witnesses report no executed cases count/);
  });

  it('does not accept a witness cited for another capability', () => {
    const other = [ob('p', 'property', 'shared.verify', [CALC_PROPERTY])];
    const verdict = clean(['property'], { demands: withDemands(['brain.parse', 'property']) }, validRun(), other);
    expect(verdict.unproven).toEqual(['no named property witness for brain.parse']);
  });

  it('does not complete fuzz from a consistently relabelled property envelope without a cited fuzz witness', { meta: { guards: ['R160.1'] } }, () => {
    const [prop] = buildCheckEnvelopes(validRun(), ['property'], WITNESSES);
    const relabelled = { ...prop!, id: 'fuzz' as const, type: 'fuzz' as const };
    const verdict = validateRunEvidence({
      candidateSha: validRun().commit, runSha: validRun().commit, dirty: false, requiredClasses: ['fuzz', 'property'],
      envelopes: [prop!, relabelled], obligations: WITNESSES.slice(0, 1), demands: [DEMANDS[0]!],
    });
    expect([verdict.completed, verdict.unprovenClasses]).toEqual([[], ['fuzz', 'property']]);
    expect(verdict.unproven[0]).toBe('no named fuzz witness for (unknown capability)');
  });

  it('falls back to an unknown capability when no demand explains a required deep class', () => {
    const verdict = validateRunEvidence({ candidateSha: validRun().commit, runSha: validRun().commit, dirty: false, requiredClasses: ['fuzz'], envelopes: [] });
    expect(verdict.unproven).toEqual(['no named fuzz witness for (unknown capability)']);
  });

  it('rejects a calculator witness that ran in an unrelated test file', { meta: { guards: ['R165.2', 'R172.2'] } }, () => {
    const run: TutorRunInput = { ...validRun(), tests: [{ file: 'qa/src/unrelated.test.ts', name: CALC_PROPERTY, status: 'passed' }] };
    const plan: PlanView = { requiredClasses: ['property'], obligations: WITNESSES.slice(0, 1), changedCapabilities: ['shared.verify'], impactedCapabilities: [], gaps: [] };
    const verdict = validateRunEvidence(evidenceInputFor(run, run.commit, plan, { receiptProblems: [], uncommitted: [] }, [DEMANDS[0]!]));
    expect(verdict.state).toBe('INCOMPLETE');
    expect([verdict.completed, verdict.unprovenClasses]).toEqual([[], ['property']]);
    expect(verdict.problems.join('\n')).toMatch(/witness "B15.*" for shared\.verify\/property ran in qa\/src\/unrelated\.test\.ts/);
    expect(buildCheckEnvelopes(run, ['property'], WITNESSES.slice(0, 1))[0]?.status).toBe('PASS');
  });
});

describe('witness paths are normalised before the capability folder check', () => {
  const REPLAY = 'relay replays a recorded reply';
  const demand = [{ capability: 'voice.relay', cls: 'replay' as const, dirs: ['backend/src/voice'] }];
  const witness = [ob('relay.replay', 'replay', 'voice.relay', [REPLAY])];
  const ranIn = (file: string) => witnessFileProblems([{ file, name: REPLAY, status: 'passed' }], demand, witness);

  it('rejects a parent-directory segment that leaves the capability folder', { meta: { guards: ['R177.1'] } }, () => {
    expect(ranIn('backend/src/voice/x.test.ts')).toEqual([]);
    expect(ranIn('backend/src/voice/sub/../x.test.ts')).toEqual([]);
    expect(ranIn('backend/src/brain/x.test.ts')).toHaveLength(1);
    expect(ranIn('backend/src/voice/../brain/x.test.ts')).toHaveLength(1);
  });

  it('rejects absolute paths, escaping paths and a sibling folder sharing the prefix', { meta: { guards: ['R177.2'] } }, () => {
    for (const file of ['/backend/src/voice/x.test.ts', '../backend/src/voice/x.test.ts', 'backend/src/voice/../../../x.test.ts', 'backend/src/voice2/x.test.ts', 'backend/src/voice.test.ts']) {
      expect(ranIn(file), file).toHaveLength(1);
    }
  });
});

describe('deepDemands from the reviewed adapter', () => {
  const adapter = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '.trust-loop', 'adapter.json'), 'utf8')) as AdapterView;
  const boundaries = async () => ((await import(new URL('../vendor/trust-loop/adapter.mjs', import.meta.url).href)) as { BOUNDARY_CLASSES: Record<string, string[]> }).BOUNDARY_CLASSES;
  const demandsFor = async (changed: string[], impacted: string[] = []) =>
    deepDemands(adapter, { changedCapabilities: changed, impactedCapabilities: impacted, obligations: [] }, await boundaries())
      .map((d) => `${d.capability}:${d.cls}`);

  it('demands property and fuzz of a parser change and property of a calculator change, separately', async () => {
    const out = await demandsFor(['brain.parse', 'shared.verify']);
    expect(out).toEqual(expect.arrayContaining(['brain.parse:property', 'brain.parse:fuzz', 'brain.parse:integration', 'shared.verify:property']));
  });

  it('demands model for memory.reading, replay for brain.practice, and nothing for the harness', async () => {
    expect(await demandsFor(['memory.reading', 'brain.practice'])).toEqual(expect.arrayContaining(['memory.reading:model', 'brain.practice:replay']));
    expect(await demandsFor(['qa.harness'])).toEqual([]);
  });

  it('derives the test directories from the capability paths', () => {
    const [d] = deepDemands(adapter, { changedCapabilities: ['shared.verify'], impactedCapabilities: [], obligations: [] }, { 'variable-input': ['property'] });
    expect(d).toEqual({ capability: 'shared.verify', cls: 'property', dirs: ['shared/src'] });
  });
});

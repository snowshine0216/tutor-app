import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { parse, stringify } from 'yaml';
import { judge, type EvidenceFile, type JudgeInput } from './evidence';
import { evidenceCriteria } from './grade-context';
import { acceptedFor, isPolicyInput } from './acceptance';

const file: EvidenceFile = parse(readFileSync(new URL('../evidence/T103.yaml', import.meta.url), 'utf8'));
const accepted = ['T1:unit','T2:ui','T3:unit','T4:unit','T5:ui','T6:eval','T7:unit','H1:human'];
const signed = file.acs.map(a => a.kind === 'human' ? { ...a, evidence: ['parent: 2026-12-18 synthetic review'] } : a);

const passing: JudgeInput = {
  file: { ...file, acs: signed }, accepted, headSha: 'abc', treeClean: true, taskLines: [], taskPaths: [],
  tests: signed.filter(a => a.kind === 'unit').flatMap(a => a.evidence.map(ref => {
    const [path, name] = ref.slice(6).split('::').map(s => s.trim());
    return { file: path, name, status: 'passed' };
  })),
  report: { sha: 'abc', dirty: false, ok: true, journeys: signed.filter(a => a.kind === 'ui').flatMap(a =>
    a.evidence.map(ref => {
      const [id, name] = ref.slice(9).split('::').map(s => s.trim());
      return { title: id + ' control', steps: [{ name, path: 'x.png' }], status: 'passed', durationMs: 12 };
    })) },
  todo: { found: true, kinds: ['unit','ui','eval','human'] },
  changedSince: () => [], read: () => 'fixture',
};

it('requires the accepted IDs and kinds independent of submitted evidence and order', { meta: { guards: ['R115.1'] } }, () => {
  const registry = readFileSync(new URL('../../tasks/acceptance.yaml', import.meta.url), 'utf8');
  expect(acceptedFor(registry, 'T103')).toEqual(accepted);
  expect(judge(passing).ok).toBe(true);
  const submit = (acs: EvidenceFile['acs']) => evidenceCriteria(stringify({ ...file, acs }), 'T103', accepted);
  expect(submit([...signed].reverse())).toEqual(accepted.map(entry => entry.split(':')[0]));
  for (const acs of [
    ...signed.map(row => signed.filter(a => a.id !== row.id)),
    signed.filter(a => !['T3','T4','T7'].includes(a.id)), [...signed, signed[0]],
    signed.map(a => a.id === 'T4' ? { ...a, id: 'NEW' } : a),
    signed.map(a => a.id === 'T4' ? { ...a, kind: 'review' as const, evidence: ['review: fixture'] } : a),
  ]) {
    expect(judge({ ...passing, file: { ...file, acs } }).ok).toBe(false);
    expect(() => submit(acs)).toThrow();
  }
});

it('requires owner review even when only the declared verification inputs change', { meta: { guards: ['R116.1'] } }, () => {
  const acs = signed.filter(a => a.id === 'T1');
  const input: JudgeInput = { ...passing, file: { task: 'T999', acs }, accepted: ['T1:unit'], todo: { found:true, kinds:['unit'] } };
  expect(judge(input).ok).toBe(true);
  for (const path of ['qa/correction-cases.json', 'qa/feature-map.yaml','qa/unused-exports.txt',
    'qa/evals/baselines/set.json', 'shared/stryker.config.json', '.github/workflows/verify.yml',
    'tasks/acceptance.yaml', 'docs/qa/corrections.md', 'qa/selftest/compare-flip.patch', 'web/tsconfig.json']) {
    expect(judge({ ...input, taskPaths: [path] }).problems.join(' '), path).toContain('human AC');
  }
});

it('rejects missing, malformed and repeated criterion declarations', () => {
  for (const source of ['{}', 'T1: []', 'T1: [bad]', 'T1: [A:unknown]', 'T1: [A:ui, A:unit]']) {
    expect(() => acceptedFor(source, 'T1')).toThrow();
  }
});

it('treats .trust-loop/ as a policy input', () => {
  expect(isPolicyInput('.trust-loop/adapter.json')).toBe(true);
});

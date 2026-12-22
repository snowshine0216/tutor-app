import { describe, expect, it } from 'vitest';
import { judgeCarrier, judgeControl, judgeMutant, mutate, type Mutation, type Run } from './judge';

const keyed: Mutation = { file: 'backend/src/voice/relay', test: 'relay-lifecycle', from: 'if (late)', to: 'if (false)', key: 'R9.2' };
const plain: Mutation = { ...keyed, key: undefined };
const row = (name: string, status: string, guards?: string[]) => ({ file: 'src/x.test.ts', name, status, ...(guards ? { guards } : {}) });
const run = (rows: Run['rows'], status: number | null = rows.some((r) => r.status === 'failed') ? 1 : 0): Run => ({ status, rows });
const control = run([row('layer', 'passed', ['R9.2']), row('other', 'passed', ['R9.1'])]);
const about = /R9\.2.*backend\/src\/voice\/relay\.ts/;

describe('a mutation that names a guard key', () => {
  it('is killed by the failure of the test carrying that key', () => {
    expect(judgeMutant(keyed, control, run([row('layer', 'failed', ['R9.2']), row('other', 'failed')]))).toBe('layer');
  });

  it('survives when only another test of the file fails', () => {
    expect(() => judgeMutant(keyed, control, run([row('layer', 'passed', ['R9.2']), row('other', 'failed', ['R9.1'])]))).toThrow(about);
  });

  it('refuses a key that no test carries', () => {
    expect(() => judgeCarrier({ ...keyed, key: 'R9.7' }, control)).toThrow(/R9\.7.*relay\.ts.*no test carries/);
    expect(() => judgeCarrier(keyed, control)).not.toThrow();
  });

  it('refuses a mutant run in which the keyed test did not run', () => {
    expect(() => judgeMutant(keyed, control, run([row('other', 'failed', ['R9.1'])]))).toThrow(about);
  });

  it('refuses a stale mutation text', () => {
    expect(() => mutate(keyed, 'nothing here')).toThrow(about);
    expect(() => mutate(keyed, 'if (late) if (late)')).toThrow(about);
    expect(mutate(keyed, 'if (late) stop();')).toBe('if (false) stop();');
  });

  it('never counts a crashed or incomplete suite as a kill', () => {
    const failed = [row('layer', 'failed', ['R9.2'])];
    const broken = [run([]), run(failed, null), run(failed, 2), { ...run(failed), error: 'ETIMEDOUT' }, run([row('layer', 'pending', ['R9.2'])])];
    for (const crashed of broken) {
      expect(() => judgeMutant(keyed, control, crashed)).toThrow(about);
      expect(() => judgeControl(keyed, crashed)).toThrow(about);
    }
  });

  it('refuses a control that is not clean', () => {
    expect(() => judgeControl(keyed, run([row('layer', 'failed', ['R9.2'])]))).toThrow(about);
    expect(() => judgeControl(keyed, run([row('layer', 'passed', ['R9.2'])], 1))).toThrow(about);
    expect(() => judgeControl(keyed, control)).not.toThrow();
  });
});

describe('a mutation without a key', () => {
  it('is killed by any failing test, and survives when none fails', () => {
    expect(judgeMutant(plain, control, run([row('other', 'failed')]))).toBe('other');
    expect(() => judgeMutant(plain, control, control)).toThrow(/backend\/src\/voice\/relay\.ts.*Survived/);
    expect(() => judgeCarrier(plain, control)).not.toThrow();
  });
});

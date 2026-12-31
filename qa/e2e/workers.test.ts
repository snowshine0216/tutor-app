import { describe, expect, it } from 'vitest';
import { e2eConfig, resolvePorts, resolveWorkers, workerPort } from './workers';

describe('resolveWorkers', () => {
  it('defaults to 3 locally, 2 on GitHub Actions, 1 with QA_REUSE=1, and lets QA_WORKERS only lower it', { meta: { guards: ['R423.1'] } }, () => {
    expect(resolveWorkers({})).toBe(3);
    expect(resolveWorkers({ GITHUB_ACTIONS: 'true' })).toBe(2);
    expect(resolveWorkers({ GITHUB_ACTIONS: 'false' })).toBe(3);
    expect(resolveWorkers({ QA_REUSE: '1' })).toBe(1);
    expect(resolveWorkers({ GITHUB_ACTIONS: 'true', QA_REUSE: '1' })).toBe(1);
    expect(resolveWorkers({ QA_WORKERS: '2' })).toBe(2);
    expect(resolveWorkers({ QA_WORKERS: '1' })).toBe(1);
    expect(resolveWorkers({ GITHUB_ACTIONS: 'true', QA_WORKERS: '1' })).toBe(1);
    expect(() => resolveWorkers({ QA_WORKERS: '4' })).toThrow(/QA_WORKERS/);
    expect(() => resolveWorkers({ GITHUB_ACTIONS: 'true', QA_WORKERS: '3' })).toThrow(/QA_WORKERS/);
    expect(() => resolveWorkers({ QA_REUSE: '1', QA_WORKERS: '2' })).toThrow(/QA_WORKERS/);
    for (const bad of ['', '0', '01', '-1', '1.5', 'abc', ' 2', '2 ']) {
      expect(() => resolveWorkers({ QA_WORKERS: bad }), bad).toThrow(/QA_WORKERS/);
    }
  });
});

describe('resolvePorts and workerPort', () => {
  it('parses QA_PORTS strictly, falls back to QA_PORT offsets, refuses 8787 and out-of-list indices', { meta: { guards: ['R423.2'] } }, () => {
    expect(resolvePorts({}, 3)).toEqual([8788, 8789, 8790]);
    expect(resolvePorts({ QA_PORT: '8830' }, 3)).toEqual([8830, 8831, 8832]);
    expect(resolvePorts({ QA_PORTS: '9100,9200,9300' }, 3)).toEqual([9100, 9200, 9300]);
    expect(resolvePorts({ QA_PORTS: '9100,9200,9300' }, 2)).toEqual([9100, 9200]);
    expect(workerPort([9100, 9200, 9300], undefined)).toBe(9100);
    expect(workerPort([9100, 9200, 9300], '2')).toBe(9300);
    expect(e2eConfig({ QA_REUSE: '1', QA_PORT: '8840' })).toEqual({ workers: 1, ports: [8840], reuse: true });
    for (const env of [{ QA_PORTS: '' }, { QA_PORTS: '9100,9100,9200' }, { QA_PORTS: '9100,9200' }, { QA_PORTS: '8787,9100,9200' }, { QA_PORTS: '9100,abc,9200' }, { QA_PORT: '8787' }, { QA_PORT: '8785' }, { QA_PORT: '8786' }, { QA_PORT: '65535' }]) {
      expect(() => resolvePorts(env, 3), JSON.stringify(env)).toThrow();
    }
    for (const bad of ['3', '-1', 'abc', '01', '']) {
      expect(() => workerPort([9100, 9200, 9300], bad), bad).toThrow();
    }
  });
});

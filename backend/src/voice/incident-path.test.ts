import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it, vi } from 'vitest';
import { fakeVoice } from './fake-provider';
import { startRelay } from './relay';
import { openDb } from '../store/db';
import { promoteVoiceIncident, loadVoiceCases, replayVoiceIncident } from './incident-replay';
import { transitionRelay } from './relay-state';

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

const exercise = async (dir: string) => {
  const f = fakeVoice({ silent: true });
  const warnings: object[] = [];
  const relay = await startRelay({
    incidentDir: dir, provider: f.provider, settings: { tutorName: 'Tutor', childName: 'secretXYZ', voice: 'v1', speed: 0 },
    socket: { sendJson: e => warnings.push(e), sendBinary: () => undefined, close: () => undefined },
    record: () => undefined, now: () => new Date(),
  });
  f.emit().userText?.('secretXYZ', true);
  relay.onText('{"type":"interrupt"}');
  f.emit().userText?.('another private phrase', true);
  f.emit().audio?.(Buffer.from('secretXYZ'));
  await vi.advanceTimersByTimeAsync(8001);
  expect(warnings).toContainEqual(expect.objectContaining({ code: 'response_timeout' }));
  await relay.onClose();
};

it('replays a real cancelled relay timeout from disk and disables capture without disrupting recovery', { meta: { guards: ['R113.1'] } }, async () => {
  vi.useFakeTimers();
  const root = mkdtempSync(join(tmpdir(), 'relay-incident-'));
  const db = openDb(join(root, 'test.db'));
  const dir = join(root, 'voice-incidents');
  try {
    db.exec("INSERT INTO attempts(id,ts,day,source,subject,skill,question,student,correct,is_right) VALUES ('keep',1,'2026-12-18','photo','math','add','3+4','7','7',1)");
    vi.stubEnv('TUTOR_VOICE_TRACE', '1');
    await exercise(dir);
    expect(readdirSync(dir)).toHaveLength(1);
    const text = readFileSync(join(dir, readdirSync(dir)[0]), 'utf8');
    expect(text).not.toMatch(/secretXYZ|private phrase|fake-session/);
    const trace = JSON.parse(text);
    expect(trace.counters.staleDropped).toBe(1);
    const fixtures = join(root, 'fixtures');
    expect(promoteVoiceIncident(trace, fixtures).created).toBe(true);
    expect(promoteVoiceIncident(trace, fixtures).deduplicated).toBe(true);
    const cases = loadVoiceCases(fixtures);
    expect(cases).toHaveLength(1);
    expect(replayVoiceIncident(cases[0].trace).ok).toBe(true);
    expect(replayVoiceIncident(cases[0].trace, (s,e) =>
      transitionRelay(e.type === 'output' ? { ...s, awaitingStart: false } : s, e)).ok).toBe(false);
    vi.stubEnv('TUTOR_VOICE_TRACE', '0');
    await exercise(dir);
    expect(readdirSync(dir)).toHaveLength(1);
    expect(db.prepare('SELECT student FROM attempts WHERE id=?').get('keep')).toEqual({ student: '7' });
  } finally { db.close(); rmSync(root, { recursive: true, force: true }); }
});

it('executes every registered voice fixture against the current relay reducer', { meta: { guards: ['R114.1'] } }, () => {
  const fixtures = loadVoiceCases(join(import.meta.dirname, '../../../qa/fixtures/voice-incidents'));
  expect(fixtures.some(f => f.trace.scenario === 'cancelled-reply')).toBe(true);
  for (const { id, trace } of fixtures) expect(replayVoiceIncident(trace).ok, id).toBe(true);
});

it('never reports corrupt or conflicting fixture contents as a duplicate', { meta: { guards: ['R118.1'] } }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tutor-dedup-'));
  const [{ trace }] = loadVoiceCases(join(import.meta.dirname, '../../../qa/fixtures/voice-incidents'));
  try {
    const first = promoteVoiceIncident(trace, dir);
    const valid = readFileSync(first.path, 'utf8');
    expect(promoteVoiceIncident({ ...trace, correlationId: 'vc-other-01' }, dir).deduplicated).toBe(true);
    const jitter = trace.events.map((event, i) => i === trace.events.length - 1 ? { ...event, tMs: event.tMs + 1 } : event);
    expect(promoteVoiceIncident({ ...trace, events: jitter }, dir).deduplicated).toBe(true);
    expect(readFileSync(first.path, 'utf8')).toBe(valid);
    for (const bad of ['partial synthetic file', valid.replace(first.id, 'wrong-id'),
      valid.replace('"tMs": 0', '"tMs": -1'),
      JSON.stringify({ ...JSON.parse(valid), unexpected: true }),
      JSON.stringify({ id: first.id, trace: { ...trace, outcome: 'ok' } })]) {
      writeFileSync(first.path, bad);
      expect(() => promoteVoiceIncident(trace, dir)).toThrow(/conflict/i);
      expect(readFileSync(first.path, 'utf8')).toBe(bad);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('redacts raw voice incident input from CLI stderr and emits safe reason codes on failure', { meta: { guards: ['R120.1'] } }, () => {
  const root = mkdtempSync(join(tmpdir(), 'voice-cli-safe-'));
  const outDir = join(root, 'out');
  const marker = 'PRIVATE_CANARY_VOICE_987';
  const script = resolve(import.meta.dirname, '../../scripts/voice-to-test.ts');
  const tsx = resolve(import.meta.dirname, '../../../node_modules/tsx/dist/cli.mjs');
  const runCli = (args: string[]) => spawnSync(process.execPath, [tsx, script, ...args], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, TMPDIR: root, HOME: root },
  });
  try {
    const cases: Array<[string, string, RegExp]> = [
      ['malformed.json', marker, /invalid_json/],
      ['unknown-key.json', JSON.stringify({ [marker]: 1 }), /invalid_voice_incident/],
      ['bad-kind.json', JSON.stringify({
        version: 1, correlationId: 'vc-probe-0001', release: '0.6.11', capability: 'voice.relay',
        scenario: 'cancelled-reply', outcome: 'timeout', expectedEffect: 'warnTimeout',
        counters: { turns: 1, timeouts: 1, staleDropped: 0 }, events: [{ tMs: 0, kind: marker }],
      }), /invalid_voice_incident/],
    ];
    for (const [name, body, code] of cases) {
      const file = join(root, name);
      writeFileSync(file, body);
      for (const args of [[file], [file, '--out-dir', outDir]]) {
        const res = runCli(args);
        expect(res.status, name).not.toBe(0);
        expect(res.stdout, name).not.toContain(marker);
        expect(res.stderr, name).not.toContain(marker);
        expect(res.stderr, name).toMatch(code);
      }
    }
    const missing = runCli([join(root, 'absent-' + marker + '.json'), '--out-dir', outDir]);
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).not.toContain(marker);
    expect(missing.stderr).toMatch(/input_read_failed/);
    expect(() => readdirSync(outDir)).toThrow();
    const [{ trace }] = loadVoiceCases(join(import.meta.dirname, '../../../qa/fixtures/voice-incidents'));
    const validFile = join(root, 'valid.json');
    writeFileSync(validFile, JSON.stringify(trace));
    const ok1 = runCli([validFile, '--out-dir', outDir]);
    expect(ok1.status).toBe(0);
    expect(ok1.stdout).toContain('created');
    expect(ok1.stderr).toBe('');
    const ok2 = runCli([validFile, '--out-dir', outDir]);
    expect(ok2.status).toBe(0);
    expect(ok2.stdout).toContain('already registered');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

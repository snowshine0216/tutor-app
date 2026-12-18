import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createVoiceTraceRecorder, isVoiceTraceEnabled, parseSafeVoiceTrace } from './incident-trace';
import { incidentCaseId, promoteVoiceIncident, replayVoiceIncident } from './incident-replay';
import { transitionRelay, type RelayEvent, type RelayState } from './relay-state';
import { openDb } from '../store/db';

describe('F01 voice event adapter privacy and fail-closed parsing', () => {
  it('strips synthetic audio, text, captions and identifiers from exported traces', () => {
    let clock = 10_000;
    const rec = createVoiceTraceRecorder({
      correlationId: 'vc-synth-001',
      release: '0.6.11',
      scenario: 'cancelled-reply',
      nowMs: () => clock,
    });
    rec.record('turn', { audio: Buffer.from('RAW_PCM_CANARY'), transcript: 'CHILD_NAME_CANARY', credential: 'CREDENTIAL_CANARY' });
    clock += 120;
    rec.record('cancel', { caption: 'CAPTION_CANARY', userId: 'USER_ID_CANARY' });
    clock += 80;
    rec.record('turn');
    clock += 50;
    rec.record('output', { generation: 0, stale: true, rawText: 'LATE_AUDIO_TEXT_CANARY' });
    clock += 8000;
    rec.record('timeout', { generation: 0 });

    const exported = rec.exportTrace('timeout', 'warnTimeout');
    expect(exported).not.toBeNull();
    const serialized = JSON.stringify(exported);
    for (const canary of ['RAW_PCM_CANARY', 'CHILD_NAME_CANARY', 'CREDENTIAL_CANARY', 'CAPTION_CANARY', 'USER_ID_CANARY', 'LATE_AUDIO_TEXT_CANARY']) {
      expect(serialized).not.toContain(canary);
    }
    expect(exported?.events.map((e) => e.tMs)).toEqual([0, 120, 200, 250, 8250]);
    expect(exported?.counters).toEqual({ turns: 2, timeouts: 1, staleDropped: 1 });
  });

  it('fails closed on unknown fields, disallowed event kinds and raw identifiers', () => {
    const valid = {
      version: 1, correlationId: 'vc-case-01', release: '0.6.11', capability: 'voice.relay',
      scenario: 'cancelled-reply', outcome: 'timeout',
      counters: { turns: 1, timeouts: 1, staleDropped: 0 },
      events: [{ tMs: 0, kind: 'turn' }],
    };
    expect(() => parseSafeVoiceTrace(valid)).not.toThrow();
    expect(() => parseSafeVoiceTrace({ ...valid, rawTranscript: 'secret' })).toThrow(/unknown trace field/);
    expect(() => parseSafeVoiceTrace({ ...valid, correlationId: 'child-real-name' })).toThrow(/correlationId/);
    expect(() => parseSafeVoiceTrace({ ...valid, events: [{ tMs: 0, kind: 'audioChunk' }] })).toThrow(/disallowed event kind/);
    expect(() => parseSafeVoiceTrace({ ...valid, events: [{ tMs: 0, kind: 'turn', text: 'hi' }] })).toThrow(/unknown event field/);
  });
});

describe('F02 cancelled-reply replay regression and deduplicated promotion', () => {
  it('fails on pre-repair transition, passes on repaired transition and deduplicates repeated promotion', () => {
    const incident = parseSafeVoiceTrace({
      version: 1, correlationId: 'vc-cancel-99', release: '0.6.11', capability: 'voice.relay',
      scenario: 'cancelled-reply', outcome: 'timeout', expectedEffect: 'warnTimeout',
      counters: { turns: 2, timeouts: 1, staleDropped: 1 },
      events: [
        { tMs: 0, kind: 'turn' },
        { tMs: 100, kind: 'cancel' },
        { tMs: 150, kind: 'turn' },
        { tMs: 200, kind: 'output', generation: 0 },
        { tMs: 8200, kind: 'timeout', generation: 0 },
      ],
    });
    // Broken pre-repair transition: late output clears waiting even while awaitingStart is true
    const brokenTransition = (s: RelayState, ev: RelayEvent) => (ev.type === 'output'
      ? { state: { ...s, waiting: false }, effects: ['cancelDeadline'] as const }
      : transitionRelay(s, ev));

    expect(replayVoiceIncident(incident, brokenTransition).ok).toBe(false);
    expect(replayVoiceIncident(incident, transitionRelay).ok).toBe(true);

    const dir = mkdtempSync(join(tmpdir(), 'tutor-f02-'));
    try {
      const first = promoteVoiceIncident(incident, dir);
      const second = promoteVoiceIncident(incident, dir);
      expect(first.created).toBe(true);
      expect(second.created).toBe(false);
      expect(second.deduplicated).toBe(true);
      expect(first.id).toBe(incidentCaseId(incident));
      expect(readdirSync(dir)).toHaveLength(1);
      // Checkpoint 6a: refuse writing into gold or baselines
      expect(() => promoteVoiceIncident(incident, join(dir, 'baselines'))).toThrow(/baselines or gold/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('F05 Tutor recovery rehearsal: disabling observation leaves store intact', () => {
  it('produces zero trace output when TUTOR_VOICE_TRACE=0 while keeping SQLite data intact', () => {
    expect(isVoiceTraceEnabled({ TUTOR_VOICE_TRACE: '0' })).toBe(false);
    expect(isVoiceTraceEnabled({})).toBe(true);
    const rec = createVoiceTraceRecorder({
      correlationId: 'vc-off-01', release: '0.6.11', scenario: 'cancelled-reply',
      enabled: isVoiceTraceEnabled({ TUTOR_VOICE_TRACE: '0' }),
    });
    rec.record('turn');
    expect(rec.exportTrace('ok')).toBeNull();

    const dir = mkdtempSync(join(tmpdir(), 'tutor-f05-'));
    try {
      const db = openDb(join(dir, 'tutor.db'));
      db.prepare('INSERT INTO attempts (id, ts, day, source, subject, skill, question, student, correct, is_right) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run('a1', 1_700_000_000_000, '2026-12-17', 'photo', 'math', 'add', '3+4', '8', '7', 0);
      const row = db.prepare('SELECT id, student, correct FROM attempts WHERE id = ?').get('a1') as { id: string; student: string; correct: string } | undefined;
      expect(row).toEqual({ id: 'a1', student: '8', correct: '7' });
      db.close();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

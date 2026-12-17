// Deterministic voice incident replay & deduplicated fixture promotion (F02, F4).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { initialRelayState, transitionRelay, type RelayEvent, type RelayState } from './relay-state';
import { parseSafeVoiceTrace, type SafeVoiceTrace } from './incident-trace';

export const incidentCaseId = (raw: unknown): string => {
  const trace = parseSafeVoiceTrace(raw);
  const digest = createHash('sha256')
    .update(JSON.stringify({ scenario: trace.scenario, expectedEffect: trace.expectedEffect ?? null, events: trace.events.map((e) => [e.kind, e.generation ?? null]) }))
    .digest('hex')
    .slice(0, 12);
  return `voice-${trace.scenario}-${digest}`;
};

export const promoteVoiceIncident = (raw: unknown, fixturesDir: string): { id: string; path: string; created: boolean; deduplicated: boolean } => {
  const trace = parseSafeVoiceTrace(raw);
  const abs = resolve(fixturesDir);
  if (/(^|\/)(baselines|gold)(\/|$)/i.test(abs.replaceAll('\\', '/'))) {
    throw new Error('incident promotion cannot write into baselines or gold directories');
  }
  const id = incidentCaseId(trace);
  const filePath = join(abs, `${id}.json`);
  const existed = existsSync(filePath);
  if (!existed) {
    mkdirSync(abs, { recursive: true });
    writeFileSync(filePath, `${JSON.stringify({ id, trace }, null, 2)}\n`, 'utf8');
  }
  return { id, path: filePath, created: !existed, deduplicated: existed };
};

export const replayVoiceIncident = (
  raw: unknown,
  step: typeof transitionRelay = transitionRelay,
): { ok: boolean; effects: string[]; finalState: RelayState } => {
  const trace = parseSafeVoiceTrace(raw);
  let state: RelayState = initialRelayState;
  const effects: string[] = [];
  for (const ev of trace.events) {
    const relayEvent: RelayEvent = (ev.kind === 'output' || ev.kind === 'timeout' || ev.kind === 'audioStarted')
      ? { type: ev.kind, generation: ev.generation ?? state.generation }
      : { type: ev.kind };
    const next = step(state, relayEvent);
    state = next.state;
    effects.push(...next.effects);
  }
  const ok = trace.expectedEffect ? effects.includes(trace.expectedEffect) : true;
  return { ok, effects, finalState: state };
};

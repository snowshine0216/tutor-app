// Deterministic voice incident replay & deduplicated fixture promotion (F02, F4).
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { lstatSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { initialRelayState, transitionRelay, type RelayEvent, type RelayState } from './relay-state';
import { parseSafeVoiceTrace, type SafeVoiceTrace } from './incident-trace';

// A replay advances on events, never on wall time. Preserve the first capture's diagnostics on disk.
const replayKey = (trace: SafeVoiceTrace) => ({
  scenario: trace.scenario,
  expectedEffect: trace.expectedEffect ?? null,
  events: trace.events.map((e) => [e.kind, e.generation ?? null]),
});

export const incidentCaseId = (raw: unknown): string => {
  const trace = parseSafeVoiceTrace(raw);
  const digest = createHash('sha256')
    .update(JSON.stringify(replayKey(trace)))
    .digest('hex')
    .slice(0, 12);
  return `voice-${trace.scenario}-${digest}`;
};

const existingMatches = (path: string, fixture: { id: string; trace: SafeVoiceTrace }) => {
  if (!lstatSync(path).isFile()) return false;
  try {
    const stored = JSON.parse(readFileSync(path, 'utf8'));
    const trace = parseSafeVoiceTrace(stored.trace);
    return isDeepStrictEqual(stored, { id: fixture.id, trace }) &&
      incidentCaseId(trace) === fixture.id && trace.correlationId === fixture.trace.correlationId &&
      trace.outcome === fixture.trace.outcome && isDeepStrictEqual(replayKey(trace), replayKey(fixture.trace));
  } catch { return false; }
};

export const promoteVoiceIncident = (raw: unknown, fixturesDir: string): { id: string; path: string; created: boolean; deduplicated: boolean } => {
  const trace = parseSafeVoiceTrace(raw);
  const abs = resolve(fixturesDir);
  let parent = abs;
  while (!existsSync(parent)) parent = dirname(parent);
  const reserved = /(^|\/)(baselines|gold)(\/|$)/i;
  if (reserved.test(abs) || reserved.test(realpathSync(parent))) {
    throw new Error('incident promotion cannot write into baselines or gold directories');
  }
  if (!trace.expectedEffect) throw new Error('incident requires an observable expected effect');
  const id = incidentCaseId(trace);
  const filePath = join(abs, `${id}.json`);
  const fixture = { id, trace: { ...trace, correlationId: 'vc-' + id.slice(-12) } };
  mkdirSync(abs, { recursive: true });
  try {
    writeFileSync(filePath, JSON.stringify(fixture, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return { id, path: filePath, created: true, deduplicated: false };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    if (!existingMatches(filePath, fixture)) throw new Error('Conflicting voice fixture, review before recovery: ' + filePath);
    return { id, path: filePath, created: false, deduplicated: true };
  }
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
  const ok = !!trace.expectedEffect && effects.includes(trace.expectedEffect);
  return { ok, effects, finalState: state };
};

export const loadVoiceCases = (dir: string) => readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(file => {
  const raw = JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const trace = parseSafeVoiceTrace(raw.trace);
  const id = incidentCaseId(trace);
  if (raw.id !== id || file !== id + '.json' || !trace.expectedEffect || Object.keys(raw).length !== 2) {
    throw new Error('Invalid incident fixture ' + file);
  }
  return { id, trace };
});

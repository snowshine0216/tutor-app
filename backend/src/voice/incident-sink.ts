import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { version } from '../../package.json';
import { createVoiceTraceRecorder, isVoiceTraceEnabled } from './incident-trace';
import type { RelayEvent } from './relay-state';

// Observe only the current timeout obligation. No audio samples, text or external IDs enter this API.
export const timeoutObserver = (dir: string | undefined, nowMs: () => number) => {
  if (!dir || !isVoiceTraceEnabled()) return undefined;
  const recorder = (cancelled: boolean) => createVoiceTraceRecorder({
    release: version, correlationId: 'vc-' + randomUUID(), nowMs,
    scenario: cancelled ? 'cancelled-reply' : 'silent-reply',
  });
  let active: ReturnType<typeof recorder> | undefined;
  let cancelled = false;
  return (event: RelayEvent, warned: boolean, stale = false) => {
    if (event.type === 'open' || event.type === 'close') {
      active = undefined;
      cancelled = false;
      return;
    }
    if (event.type === 'cancel') cancelled = true;
    if (event.type === 'audioStarted') cancelled = false;
    if (event.type === 'turn') {
      active = recorder(cancelled);
      if (cancelled) active.record('cancel');
    }
    if (!active) return;
    // Each new turn starts its own relative generation. Only matching callbacks reach the observer.
    active.record(event.type, { stale });
    if (warned) {
      const trace = active.exportTrace('timeout', 'warnTimeout');
      active = undefined;
      if (!trace) return;
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(join(dir, trace.correlationId + '.json'), JSON.stringify(trace), { flag: 'wx', mode: 0o600 });
    }
    if (event.type === 'output' && !stale || event.type === 'interrupt') active = undefined;
  };
};

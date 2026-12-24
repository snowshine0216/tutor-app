import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { readText, writeAtomic } from './files.ts';
import { currentSha } from './release.ts';
import { setPauseFile } from './pause.ts';
import type { Layout, State } from './types.ts';

export const emptyState = (): State => ({
  live: null, previous: null, failed: {}, paused: false, phase: 'idle', candidate: null, backup: null, blocked: null,
});

export const statePath = (layout: Layout): string => join(layout.stateDir, 'state.json');

export const readState = (layout: Layout): State => {
  const text = readText(statePath(layout));
  if (!text) return emptyState();
  return { ...emptyState(), ...(JSON.parse(text) as Partial<State>) };
};

export const rebuildBrokenState = (layout: Layout, log: (line: string) => void): State => {
  const path = statePath(layout);
  if (!existsSync(path)) return emptyState();
  try { return readState(layout); }
  catch {
    renameSync(path, existsSync(`${path}.broken`) ? `${path}.broken-${Date.now()}` : `${path}.broken`);
    const next = { ...emptyState(), live: currentSha(layout), phase: 'idle' as const };
    writeState(layout, next);
    setPauseFile(layout, true);
    log('state.json was unreadable; kept as state.json.broken, rebuilt from current, deploys paused');
    return next;
  }
};

export const writeState = (layout: Layout, state: State): void => {
  writeAtomic(statePath(layout), `${JSON.stringify(state)}\n`);
};

export const lockPath = (layout: Layout): string => join(layout.stateDir, 'lock');

import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { readText, writeAtomic } from './files.ts';
import { currentSha } from './release.ts';
import { setPauseFile } from './pause.ts';
import type { Layout, State } from './types.ts';

export const emptyState = (): State => ({
  live: null, previous: null, failed: {}, paused: false, phase: 'idle', candidate: null, backup: null, blocked: null,
});

export const statePath = (layout: Pick<Layout, 'stateDir'>): string => join(layout.stateDir, 'state.json');

export const readState = (layout: Pick<Layout, 'stateDir'>): State => {
  const text = readText(statePath(layout));
  if (text === undefined) throw new Error('state.json is missing');
  if (!text.trim()) throw new Error('state.json is empty');
  return { ...emptyState(), ...(JSON.parse(text) as Partial<State>) };
};

const keepBroken = (path: string): void => {
  renameSync(path, existsSync(`${path}.broken`) ? `${path}.broken-${Date.now()}` : `${path}.broken`);
};

const rebuiltFromCurrent = (layout: Layout, log: (line: string) => void): State => {
  const next = { ...emptyState(), live: currentSha(layout), phase: 'idle' as const };
  writeState(layout, next);
  setPauseFile(layout, true);
  log('state.json was unreadable; kept as state.json.broken, rebuilt from current, deploys paused');
  return next;
};

export const rebuildBrokenState = (layout: Layout, log: (line: string) => void): State => {
  const path = statePath(layout);
  if (!existsSync(path)) return currentSha(layout) ? rebuiltFromCurrent(layout, log) : emptyState();
  try { return readState(layout); }
  catch {
    keepBroken(path);
    return rebuiltFromCurrent(layout, log);
  }
};

export const writeState = (layout: Layout, state: State): void => {
  writeAtomic(statePath(layout), `${JSON.stringify(state)}\n`);
};

export const lockPath = (layout: Layout): string => join(layout.stateDir, 'lock');

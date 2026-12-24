import { join } from 'node:path';
import { readText, writeAtomic } from './files.ts';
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

export const writeState = (layout: Layout, state: State): void => {
  writeAtomic(statePath(layout), `${JSON.stringify(state)}\n`);
};

export const lockPath = (layout: Layout): string => join(layout.stateDir, 'lock');

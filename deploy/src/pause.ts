import { existsSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Layout } from './types.ts';

export const pausePath = (layout: Layout): string => join(layout.stateDir, 'paused');

export const isPaused = (layout: Layout): boolean => existsSync(pausePath(layout));

export const setPauseFile = (layout: Layout, paused: boolean): void => {
  if (paused) { writeFileSync(pausePath(layout), 'paused\n'); return; }
  try { unlinkSync(pausePath(layout)); } catch { /* already resumed */ }
};

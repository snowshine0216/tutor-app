// Test helper: a config whose dataDir is a fresh temp folder, so tests never write into backend/data.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from './config';

export const testConfig = (env: Record<string, string | undefined> = {}) =>
  ({ ...loadConfig(env), dataDir: mkdtempSync(join(tmpdir(), 'tutor-test-')) });

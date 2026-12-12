// Test helper: a config whose dataDir is a fresh temp folder, so tests never write into the live data folder.
// The temp root is checked before anything is made in it: a TMPDIR inside the live data is refused (T57 C12-12).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIVE_DATA_DIR, loadConfig } from './config';
import { assertScratchDataDir } from './safety';

const scratchDir = () => {
  const root = tmpdir();
  assertScratchDataDir(join(root, 'tutor-test-check'), [root], LIVE_DATA_DIR);
  const dir = mkdtempSync(join(root, 'tutor-test-'));
  assertScratchDataDir(dir, [root], LIVE_DATA_DIR);
  return dir;
};

export const testConfig = (env: Record<string, string | undefined> = {}) => ({ ...loadConfig(env), dataDir: scratchDir() });

// C3: tests never touch the child's live data (D17). loadConfig({}) defaults dataDir to backend/data.
import { isTest, matchLines, type Check, type SourceFile } from './types';

const FIX = 'use testConfig() from backend/src/test-config.ts, which gives each test a fresh temp dataDir';

const serverFromLoadConfig = (f: SourceFile) =>
  /buildServer\(/.test(f.text) ? matchLines('C3', f, /loadConfig\(/, `a server built in a test must not use loadConfig(): ${FIX}`) : [];

export const testDataDirCheck: Check = {
  id: 'C3',
  title: 'Tests use a temp dataDir, never backend/data',
  run: (files) => files.filter((f) => isTest(f.path)).flatMap((f) => [
    ...serverFromLoadConfig(f),
    ...matchLines('C3', f, /backend\/data/, `a test must not name backend/data: ${FIX}`),
  ]).sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
};

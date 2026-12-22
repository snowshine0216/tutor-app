// C3: tests never touch the child's live data (D17). loadConfig({}) defaults dataDir to backend/data.
import { blankCaseNames } from '../guards/case-names';
import { isTest, matchLines, type Check, type SourceFile } from './types';

// Using the path (fs, db, config) is the hazard; naming it as data, as the guards' own tests do, is not.
const PATH_USE = /\b(openDb|readFileSync|writeFileSync|mkdirSync|rmSync|readdirSync|copyFileSync|join|resolve|TUTOR_DATA_DIR|dataDir)\b.*backend\/data/;
const FIX ='use testConfig() from backend/src/test-config.ts, which gives each test a fresh temp dataDir';

const serverFromLoadConfig = (f: SourceFile) =>
  /buildServer\(/.test(f.text) ? matchLines('C3', f, /loadConfig\(/, `a server built in a test must not use loadConfig(): ${FIX}`) : [];

export const testDataDirCheck: Check = {
  id: 'C3', guards: ['R2.1'],
  title: 'Tests use a temp dataDir, never backend/data',
  run: (files) => files.filter((f) => isTest(f.path)).map(blankCaseNames).flatMap((f) => [
    ...serverFromLoadConfig(f),
    ...matchLines('C3', f, PATH_USE, `a test must not open, read or write backend/data: ${FIX}`),
    ...matchLines('C3', f, /loadConfig\([^)]*\)\s*\.\s*dataDir\b/, `loadConfig().dataDir defaults to backend/data: ${FIX}`),
  ]).sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line),
};

// C1: API keys are read from the environment in exactly one place (CLAUDE.md: keys only via backend config).
import { isCode, isTest, matchLines, type Check } from './types';

const SECRET_ENV = /process\.env(\?\.\[?|\.|\[)['"]?[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD)\b|\{[^}]*\b[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD)\b[^}]*\}\s*=\s*process\.env\b/;
const OWNER = 'backend/src/config.ts';

export const envCheck: Check = {
  id: 'C1', guards: ['R17.1'],
  title: 'Secret env variables are read only in backend/src/config.ts',
  run: (files) => files
    .filter((f) => isCode(f.path) && !isTest(f.path) && f.path !== OWNER)
    .flatMap((f) => matchLines('C1', f, SECRET_ENV,
      `read keys through loadConfig(process.env) and requireKey(cfg, id) from ${OWNER}, never process.env directly`)),
};

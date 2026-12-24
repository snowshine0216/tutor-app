import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

// Stryker only (docs/qa/verification.md): `npm test` still runs the growth and size tests with vitest.config.ts.
// The deployer tests import deploy/, which is not in Stryker's copy, and touch none of the files it mutates.
const DEPLOY = ['src/deploy/**', 'src/deploy-files/**'];
export default mergeConfig(base, defineConfig({ test: { exclude: [...configDefaults.exclude, '**/*.growth.test.ts', ...DEPLOY] } }));

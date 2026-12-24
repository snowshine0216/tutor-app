import { configDefaults, defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.ts';

// Stryker only (docs/qa/verification.md): `npm test` still runs the growth and size tests with vitest.config.ts.
export default mergeConfig(base, defineConfig({ test: { exclude: [...configDefaults.exclude, '**/*.growth.test.ts'] } }));

// The gate an agent must pass before claiming a task done. Order: cheapest signal first.
// Each workspace's vitest also writes its results as JSON; verify gathers them into the run's tests.json.
export const TEST_RESULTS_FILE = '.vitest-results.json';

export const VERIFY_STEPS = [
  { name: 'checks', command: 'npm run verify:checks' },
  { name: 'typecheck', command: 'npm run typecheck' },
  { name: 'test', command: `npm test --workspaces --if-present -- --reporter=default --reporter=json --outputFile.json=${TEST_RESULTS_FILE}` },
  { name: 'offline', command: 'node_modules/.bin/tsx qa/src/offline.ts' },
  // T55c (parent 2026-12-12): grade the tests themselves; fails when verify.ts falls below 85 % (shared/stryker.config.json).
  { name: 'mutate', command: 'npm run -s mutate' },
  { name: 'build', command: 'npm run build' },
  // The journeys drive the build above in installed Chrome; verify.ts points their output into this run's folder.
  { name: 'e2e', command: 'npm run -s verify:e2e -w @tutor/qa' },
] as const;

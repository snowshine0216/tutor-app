// The gate an agent must pass before claiming a task done. Order: cheapest signal first.
export const VERIFY_STEPS = [
  { name: 'checks', command: 'npm run verify:checks' },
  { name: 'typecheck', command: 'npm run typecheck' },
  { name: 'test', command: 'npm test' },
  { name: 'build', command: 'npm run build' },
] as const;

// The guard metadata a test declares (docs/SPEC-code-guards.md D1, D3). Every workspace gets this one augmentation
// through `files` in tsconfig.base.json.
import 'vitest';

declare module 'vitest' {
  interface TaskMeta {
    /** Correction keys R<n>.<k> this test guards. */
    guards?: string[];
    /** Exact expanded full names, for a title that is not one plain string. */
    cases?: string[];
  }
}

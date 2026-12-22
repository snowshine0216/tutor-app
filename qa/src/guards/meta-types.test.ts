// `meta: { guards, cases }` is typed in every workspace (shared/src/vitest-meta.d.ts). The check is the typecheck.
import { expectTypeOf, it, type TaskMeta } from 'vitest';

it('TaskMeta carries guard keys and cases as string lists', () => {
  expectTypeOf<TaskMeta['guards']>().toEqualTypeOf<string[] | undefined>();
  expectTypeOf<TaskMeta['cases']>().toEqualTypeOf<string[] | undefined>();
});

// Shared shapes of the code guards (docs/SPEC-code-guards.md, sections 2 and 3).

/** One declaration of one key `R<n>.<k>` on an executable test, check or journey. */
export type Guard = {
  key: string;
  correction: string;
  kind: 'test' | 'check' | 'journey';
  file: string;
  line: number;
  /** Enclosing describe titles; a title that is not one plain string is kept as its source text. */
  describe: readonly string[];
  /** Own title of the test; for a check, its id (C10), which is also what its execution record names. */
  title: string;
  /** Exact expanded FULL names (vitest fullName: describe titles and own title joined by a space). */
  cases?: readonly string[];
  /** Normalized assertion statements of the callback; empty for a check. */
  assertions: readonly string[];
  /** The callback's syntax (a check's `run`) without layout or comments; absent when there is none to read. */
  body?: string;
  /** Same-file functions the callback reaches, and the rows of the tables around it; absent when there are none. */
  helpers?: string;
  rows?: string;
};

export type Problem = { key: string | null; path: string; line: number; message: string };
export type Extraction = { guards: Guard[]; problems: Problem[] };

export const extraction = (guards: Guard[] = [], problems: Problem[] = []): Extraction => ({ guards, problems });
export const combine = (parts: readonly Extraction[]): Extraction =>
  extraction(parts.flatMap((p) => p.guards), parts.flatMap((p) => p.problems));

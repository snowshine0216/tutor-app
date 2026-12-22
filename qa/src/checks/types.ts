// Shared shapes and helpers for repo checks. Every check is a pure function of the repo's files.
export type SourceFile = { path: string; text: string };
export type BaseSnapshot = { rev: string; files: ReadonlyMap<string, string> };
export type Finding = { integrity?: true; check: string; path: string; line: number; message: string };
/** `guards` are the check's correction keys (docs/SPEC-code-guards.md D4). */
export type Check = { id: string; title: string; guards?: readonly string[]; run: (files: readonly SourceFile[], base?: BaseSnapshot) => Finding[] };

export const isTest = (path: string) => /\.test\.tsx?$/.test(path);
export const isCode = (path: string) => /\.(ts|tsx|mjs|js)$/.test(path);

export const matchLines = (id: string, file: SourceFile, pattern: RegExp, message: string): Finding[] =>
  file.text.split('\n').flatMap((text, i) => (pattern.test(text) ? [{ check: id, path: file.path, line: i + 1, message }] : []));

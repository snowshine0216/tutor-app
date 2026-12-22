// Pure: the files a verify run and an evidence capture write, so verify:done can read them back.
import { relative } from 'node:path';
import type { TestRow } from './evidence';

type Assertion = { fullName: string; status: string; meta?: { guards?: unknown } };
type VitestJson = { testResults?: readonly { name: string; assertionResults?: readonly Assertion[] }[] };

const guardsOf = ({ meta }: Assertion) =>
  Array.isArray(meta?.guards) && meta.guards.every((g) => typeof g === 'string') ? { guards: meta.guards as string[] } : {};

export const testRows = (json: VitestJson, root: string): TestRow[] =>
  (json.testResults ?? []).flatMap((f) => (f.assertionResults ?? []).map((a) => ({ file: relative(root, f.name), name: a.fullName, status: a.status, ...guardsOf(a) })));

export type LogInput = { sha: string; dirty: boolean; at: string; command: string; exit: number | null; output: string };

// The header is what verify:done checks: the commit it ran on, a clean tree, and the exit code of the command itself
// (not of a pipe after it, as in P1 where `| cut` printed rc=0).
export const logText = (l: LogInput): string =>
  `commit: ${l.sha}\ndirty: ${l.dirty}\nat: ${l.at}\ncommand: ${l.command}\nexit: ${l.exit}\n---\n${l.output}`;

// porcelain status lines outside qa/evidence/ (earlier captures of the same batch are allowed).
export const dirtyOutsideEvidence = (porcelain: string): string[] =>
  porcelain.split('\n').filter(Boolean).map((l) => l.slice(3)).filter((p) => !p.startsWith('qa/evidence/'));

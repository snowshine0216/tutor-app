import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { MUTATION_PARTS, PART_NAMES, partCommands, runMutationPart } from './mutation-parts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const readJson = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const stripMutate = (cmd: string) => cmd.replace(/\s+--mutate\s+\S+/, '').trim();
const mutateFiles = (cmd: string): string[] => {
  const match = /\s--mutate\s+(\S+)/.exec(cmd);
  return match ? match[1].split(',') : [];
};

describe('mutation-parts: complete partition of npm run mutate', () => {
  it('covers every file in qa/stryker.config.json exactly once across qa parts', { meta: { guards: ['R296.1'] } }, () => {
    const config = readJson('qa/stryker.config.json') as { mutate: string[] };
    const listed = PART_NAMES.flatMap((name) => MUTATION_PARTS[name]).flatMap(mutateFiles);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...config.mutate].sort());
    expect(PART_NAMES).toEqual(['rest', 'qa-1', 'qa-2', 'qa-3', 'qa-4']);
  });

  it('matches the commands of package.json mutate script when --mutate and duplicates are removed', { meta: { guards: ['R296.2'] } }, () => {
    const pkg = readJson('package.json') as { scripts: { mutate: string; 'mutate:part': string } };
    const expected = pkg.scripts.mutate.split('&&').map((s) => s.trim());
    const fromParts = [...new Set(PART_NAMES.flatMap((name) => MUTATION_PARTS[name]).map(stripMutate))];
    expect(fromParts).toEqual(expected);
    expect(pkg.scripts['mutate:part']).toBe('tsx qa/src/mutation-part-cli.ts');
  });

  it('matches the workflow matrix part names exactly', { meta: { guards: ['R296.3'] } }, () => {
    const workflow = parse(readFileSync(join(root, '.github/workflows/verify.yml'), 'utf8'));
    expect(workflow.jobs.mutate.strategy.matrix.part).toEqual(PART_NAMES);
  });

  it('stops at the first failing command with its exit code and rejects bad part names', { meta: { guards: ['R296.4'] } }, () => {
    const seen: string[] = [];
    const code = runMutationPart(['rest'], (cmd) => {
      seen.push(cmd);
      return seen.length === 2 ? 42 : 0;
    });
    expect(code).toBe(42);
    expect(seen).toEqual(MUTATION_PARTS.rest.slice(0, 2));
    expect(runMutationPart(['rest'], () => 0)).toBe(0);
    expect(runMutationPart([], () => 0)).toBe(2);
    expect(runMutationPart(['nope'], () => 0)).toBe(2);
    expect(runMutationPart(['qa-1', 'extra'], () => 0)).toBe(2);
    expect(partCommands('toString')).toBeUndefined();
    expect(partCommands('__proto__')).toBeUndefined();
  });
});

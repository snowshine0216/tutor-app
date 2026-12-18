import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { acceptedFor, REGISTRY } from './acceptance';
import { evidenceCriteria } from './grade-context';
import { parse } from 'yaml';

// An evidence file that does not parse makes verify:done crash for its task, and nothing else notices
// (T45 and T46 H1 had an unquoted ": " and failed to load for a day before anyone ran verify:done on them).
const DIR = new URL('../evidence/', import.meta.url);
const registry = readFileSync(new URL('../../' + REGISTRY, import.meta.url), 'utf8');
const files = readdirSync(DIR).filter((f) => f.endsWith('.yaml'));

describe('qa/evidence/*.yaml', () => {
  it('there are evidence files to check', () => expect(files.length).toBeGreaterThan(10));

  it.each(files)('%s parses and names its own task', (f) => {
    const doc = parse(readFileSync(new URL(f, DIR), 'utf8')) as { task?: string; acs?: unknown[] };
    expect(doc.task).toBe(f.replace(/\.yaml$/, ''));
    expect(Array.isArray(doc.acs)).toBe(true);
    const id = f.replace(/\.yaml$/, '');
    expect(() => evidenceCriteria(readFileSync(new URL(f, DIR), 'utf8'), id, acceptedFor(registry, id))).not.toThrow();
  });
});

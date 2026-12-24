import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { transcript } from './letter-transcript';

type Blank = { sentence: string; key: string; word: string; clue: string; accepted: string[] };
type Entry = { blank: number; reply: string; mode: 'once' | 'afterYes'; source: 'gen' | 'existing' };
type Fixture = { blanks: Blank[]; entries: Entry[] };

const FIXTURE: Fixture = JSON.parse(readFileSync(new URL('./letter-right.fixture.json', import.meta.url), 'utf8'));

const checkEntry = (entry: Entry): string | undefined => {
  const b = FIXTURE.blanks[entry.blank]!;
  const s = transcript({ sentence: b.sentence, answer: b.key, accepted: b.accepted, evidence: b.clue, hasNext: true });
  s.say(entry.reply);
  if (entry.mode === 'once') {
    const saved = s.saved();
    const ok = saved.length === 1 && saved[0]!.right;
    return ok ? undefined : `once | ${b.sentence} (${b.key}) | "${entry.reply}" -> saved=${JSON.stringify(saved)} line="${s.lines()[0]}"`;
  }
  const afterFirst = s.saved();
  if (afterFirst.length === 1 && afterFirst[0]!.right) return undefined;
  if (afterFirst.length > 0) return `afterYes | ${b.sentence} (${b.key}) | "${entry.reply}" -> early=${JSON.stringify(afterFirst)}`;
  s.say('yes');
  const saved = s.saved();
  const ok = saved.length === 1 && saved[0]!.right;
  return ok ? undefined : `afterYes | ${b.sentence} (${b.key}) | "${entry.reply}" -> saved=${JSON.stringify(saved)} lines=${JSON.stringify(s.lines())}`;
};

describe('B2: every right reply on origin/main stays right', () => {
  it('saves every fixture reply right once (at once where main did it at once, else at once or after yes)', { meta: { guards: ['R271.2'] }, timeout: 25_000 }, () => {
    expect(FIXTURE.entries.length).toBeGreaterThanOrEqual(1500);
    const failures = FIXTURE.entries.map(checkEntry).filter((x): x is string => x !== undefined);
    expect(failures.length, `${failures.length} lost right replies:\n${failures.slice(0, 25).join('\n')}`).toBe(0);
  });
});

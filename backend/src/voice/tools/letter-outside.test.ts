import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assessReadingAnswer } from '@tutor/shared';
import { parseLesson } from '../../brain/reading';
import { readingKit } from './reading';

type QEntry = readonly [string, Record<string, unknown>];
type Row = readonly [number, readonly string[], readonly unknown[], readonly unknown[], unknown];
type Fixture = { questions: readonly QEntry[]; rows: readonly Row[] };

const FIXTURE: Fixture = JSON.parse(readFileSync(new URL('./letter-outside.fixture.json', import.meta.url), 'utf8'));
type FullFixture = Fixture & { accepted?: readonly (readonly string[] | null)[] };
const FULL_FIXTURE = FIXTURE as FullFixture;

const compactOut = (out: readonly unknown[]) => out.map((o) => {
  if (Array.isArray(o)) return o;
  const d = o as Record<string, unknown>;
  return { c: d.checked ?? null, r: d.right ?? null, n: d.not_an_answer ?? null, cf: d.confirm ?? null, h: d.her_answer ?? null };
});

const runReply = async (kit: ReturnType<typeof readingKit>, r: string, focus: number) => {
  if (r.startsWith('@')) {
    const output = (await kit.run([{ callId: 'c', name: 'check_answer', args: { n: focus, answer: r.slice(1) } }]))[0]!.output;
    return { focus, out: output };
  }
  const t = kit.resolveTurn(r, focus);
  kit.noteAudioDone();
  return { focus: t.kind === 'advance' ? t.nextN : focus, out: [t.kind, 'speak' in t ? t.speak : ''] };
};

const runRow = async ([qi, replies]: Row) => {
  const [subject, q] = FIXTURE.questions[qi]!;
  const lesson = { id: 'x', ...parseLesson(JSON.stringify({ subject, questions: [q, q] })) };
  const saved: unknown[] = [];
  const out: unknown[] = [];
  let focus = 1;
  const kit = readingKit(lesson, { judgeAnswers: true,
    focus: () => focus,
    onAnswer: (n, a, v) => saved.push([n, a, v.right]),
    onHelp: (n) => saved.push([n, 'HELP']),
  });
  for (const r of replies) {
    const step = await runReply(kit, r, focus);
    focus = step.focus;
    out.push(step.out);
  }
  return { saved, out: compactOut(out), assess: assessReadingAnswer(lesson.questions[0]!, replies[0]!.replace(/^@/, '')) };
};

const normCompact = (xs: readonly unknown[]) => xs.map((x) => {
  if (Array.isArray(x)) return x;
  const d = x as Record<string, unknown>;
  return { c: d.c ?? null, r: d.r ?? null, n: d.n ?? null, cf: d.cf ?? null, h: d.h ?? null };
});

describe('B8: non-letter questions and replies match origin/main', () => {
  it('matches accepted answers for every non-letter fixture question', () => {
    if (!FULL_FIXTURE.accepted) return;
    const diffs = FULL_FIXTURE.questions.flatMap(([subject, q], i) => {
      const lesson = { id: 'x', ...parseLesson(JSON.stringify({ subject, questions: [q, q] })) };
      const spec = lesson.questions[0]!.answerSpec;
      const got = spec?.kind === 'english-fill' ? [...spec.accepted] : null;
      const exp = FULL_FIXTURE.accepted![i] ?? null;
      return JSON.stringify(got) === JSON.stringify(exp) ? [] : [`${q.sentence} (${q.answer}): exp=${JSON.stringify(exp)} got=${JSON.stringify(got)}`];
    });
    expect(diffs).toEqual([]);
  });

  it('matches saved answers, outcome kind, spoken line and assessment for every fixture row', { meta: { guards: ['R271.5'] }, timeout: 30_000 }, async () => {
    const failures: string[] = [];
    for (const row of FIXTURE.rows) {
      const [qi, replies, expSaved, expOut, expAssess] = row;
      const got = await runRow(row);
      const q = FIXTURE.questions[qi]![1].sentence as string;
      const exp = { saved: expSaved, out: normCompact(expOut), assess: expAssess };
      if (JSON.stringify(got) !== JSON.stringify(exp)) {
        failures.push(`${q} | ${JSON.stringify(replies)}\n  exp=${JSON.stringify(exp)}\n  got=${JSON.stringify(got)}`);
      }
    }
    expect(failures.length, `${failures.length} diffs:\n${failures.slice(0, 12).join('\n')}`).toBe(0);
  });
});

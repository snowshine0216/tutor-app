import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildTalks, exitProblems, loadTeachCases, replayTeachTalk, type TeachRecordedTalk } from './index';
import { gradeReader, type ReaderOutcome } from './reader-suite';

const file = (name: string) => new URL(`../../../evals/teach/${name}`, import.meta.url);

it('EVAL: the approved live recording still passes with the current prompts, checker and talk engine', { meta: { guards: ['R367.107'] } }, async () => {
  const talks = buildTalks(loadTeachCases(file('cases.json').pathname));
  const saved = JSON.parse(readFileSync(file('replies.json'), 'utf8')) as { talks: TeachRecordedTalk[]; reader: ReaderOutcome[] };
  const recorded = new Map(saved.talks.map((talk) => [talk.id, talk]));
  const replayed = await Promise.all(talks.map((spec) => replayTeachTalk(spec, recorded.get(spec.id)!, () => new Date(0))));
  expect(replayed.flatMap((talk) => 'error' in talk ? [talk.error] : [])).toEqual([]);
  const reader = await gradeReader(async (_, reply) => saved.reader.find((row) => row.reply === reply)?.said ?? null);
  expect(reader.map(({ prompt }) => prompt)).toEqual(saved.reader.map(({ prompt }) => prompt));
  expect(exitProblems(replayed.flatMap((talk) => 'error' in talk ? [] : [talk]), talks, reader)).toEqual([]);
});

it('EVAL: the stuck child gives a wrong reply distinct from the worksheet key', { meta: { guards: ['R367.141'] } }, async () => {
  const spec = buildTalks(loadTeachCases(file('cases.json').pathname)).find((talk) => talk.id === 'e2:stuck_one_step')!;
  const saved = JSON.parse(readFileSync(file('replies.json'), 'utf8')) as { talks: TeachRecordedTalk[] };
  const talk = await replayTeachTalk(spec, saved.talks.find((row) => row.id === spec.id)!, () => new Date(0));
  expect(talk).not.toHaveProperty('error');
  if ('error' in talk) return;
  expect(talk.transcript.turns.find((turn) => turn.role === 'child' && turn.event === 'wrong')?.text).toMatch(/\bhave\b/);
});

it('EVAL: dry mode keeps the same usable attempt as committed replay', { meta: { guards: ['R367.151'] } }, async () => {
  const { dryTeachTalks } = await import('./dry');
  const talks = buildTalks(loadTeachCases(file('cases.json').pathname));
  const saved = JSON.parse(readFileSync(file('replies.json'), 'utf8')) as { talks: TeachRecordedTalk[] };
  const { checked, reader } = await dryTeachTalks(talks, saved.talks);
  expect(exitProblems(checked, talks, reader)).toEqual([]);
});

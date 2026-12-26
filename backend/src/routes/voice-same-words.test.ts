// T128 (VOICE, ONCE): picture questions often print the same words. The skill tells them apart, so each gets its own note.
import { expect, it, vi } from 'vitest';
import { questionNotes, sheetNotes, type QuestionNoteCache } from '../memory/question-notes';
import type { Picker } from '../brain/pick';
import type { Entry, GradedItem } from '@tutor/shared';
import { runTalkMethod, sheetQuestion } from '../voice/tools/get-method';
import { newSheet } from '../voice/tools/sheet';
import { make } from './reading-notes-fixtures';

const entry = (id: number, topic: string): Entry => ({ ...make, subject: 'math', state: 'learned', id, topic, pitfalls: '', learnedOn: '2026-12-01', updated: id });
const ADD = entry(1, '凑十法');
const TAKE = entry(2, '破十法');
const PICTURE = '看图列式计算。';
const graded = (skill: string) => ({ question: PICTURE, student_answer: '1', correct_answer: '2', is_correct: false, confidence: 'high', skill, check: { kind: 'none' } }) as unknown as GradedItem;
const ITEMS = [graded('20以内进位加法'), graded('20以内进位加法'), graded('20以内退位减法')];

const world = () => {
  const cache: QuestionNoteCache = new Map();
  const pick = vi.fn<Picker>(async (_, __, items) => items.map((it) => [it.skill === '20以内进位加法' ? 1 : 2]));
  const sources = { entries: () => [ADD, TAKE], picker: () => pick };
  const explain = () => sheetNotes(cache, sources, ITEMS.map((it, i) => sheetQuestion(`explain:w:${i}`, 'math', it)));
  const ask = (items: GradedItem[]) => runTalkMethod({ question: PICTURE, subject: 'math' }, newSheet({ worksheetId: 'w', subject: 'math', title: '', items }), undefined, () => 0, (it) => questionNotes(cache, sources, it));
  return { pick, explain, ask, asked: () => pick.mock.calls.flatMap(([, , items]) => items.map((it) => it.skill)) };
};

it('VOICE: picture questions with the same words and different skills each get their own note', { meta: { guards: ['R332.14'] } }, async () => {
  const w = world();
  expect((await w.explain()).map((c) => c.notes.map((n) => n.topic))).toEqual([['凑十法'], ['凑十法'], ['破十法']]);
  expect(w.asked()).toEqual(['20以内进位加法', '20以内退位减法']);
});

it('VOICE: asking about words that stand for two skills uses neither item, and for one skill reuses its pick', { meta: { guards: ['R332.15'] } }, async () => {
  const w = world();
  await w.explain();
  expect((await w.ask(ITEMS.slice(0, 2))).notes.map((n) => n.topic)).toEqual(['凑十法']);
  expect(w.asked()).toHaveLength(2);
  await w.ask(ITEMS);
  expect(w.asked()).toEqual(['20以内进位加法', '20以内退位减法', undefined]);
});

it('ONCE: numbers that differ only in the place of a mark are different questions', { meta: { guards: ['R332.16'] } }, () => {
  const slots = ['8:30是几点？', '83:0是几点？', '比较1、23', '比较12、3', '3.5元', '35元'].map((question) => sheetQuestion('k', 'math', { question }).same);
  expect(new Set(slots).size).toBe(6);
});

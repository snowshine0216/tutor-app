// F08: the J1 explanation-note journey proves something only while the keyword search disagrees with its scripted pick.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { chooseNotes } from '../../backend/src/memory/notes';
import { BY_SEARCH, PICKED } from '../e2e/journeys/explain-notes';

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`../fixtures/replies/${name}`, import.meta.url), 'utf8'));

it('F08 J1 explanation note: the keyword search would choose the other note than the scripted pick', { meta: { guards: ['R250.1'] } }, () => {
  const reply = fixture('sheet-1.json').reply as { items: Array<{ question: string; skill?: string; is_correct: boolean }> };
  const wrong = reply.items.filter((item) => !item.is_correct);
  const entries = [PICKED, BY_SEARCH].map((note, i) => ({ ...note, id: i + 1, pitfalls: '', grade: '一年级' as const, semester: '上半学期' as const, term: '一年级 上半学期' as const, learnedOn: '', updated: 0 }));
  expect(fixture('note-pick.json').reply.items).toEqual([{ i: 0, notes: [1] }]);
  expect(wrong).toHaveLength(1);
  const found = chooseNotes(entries, { subject: 'math', question: wrong[0].question, skill: wrong[0].skill });
  expect(found.notes.map((n) => n.topic)).toEqual([BY_SEARCH.topic]);
});

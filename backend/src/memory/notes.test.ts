import { describe, expect, it, vi } from 'vitest';
import type { Entry } from '@tutor/shared';
import { openDb } from '../store/db';
import { saveKnowledge } from './knowledge';
import * as rank from './note-rank';
import { chooseNotes, notesFor, screenQuestion } from './notes';

const note = (id: number, topic: string, text: string, more: Partial<Entry> = {}): Entry =>
  ({ id, subject: 'math', topic, note: text, pitfalls: '', state: 'learned', learnedOn: '', updated: 0, ...more });
const notes = [
  note(1, '凑十法', '看大数，分小数，先凑成十。9 + 4 = 13'),
  note(2, '破十法', '个位不够减，先用 10 减。13 − 9 = 4'),
  note(3, '比大小', '先算出两边各是多少，再比'),
  note(4, '整时和半时', '分针指 12 是几时'),
  note(5, 'am, is, are', 'I am. He is. They are', { subject: 'english' }),
  note(6, 'his and her', 'A boy: his. A girl: her', { subject: 'english' }),
];
const found = (question: string, skill?: string, subject: Entry['subject'] = 'math') => {
  const chosen = chooseNotes(notes, { subject, question, skill });
  return { via: chosen.via, ids: chosen.notes.map((n) => n.id) };
};

describe('chooseNotes: one question gets its linked note, a search result or nothing', () => {
  it('returns the linked note only and never searches', () => {
    const search = vi.spyOn(rank, 'searchNotes');
    const chosen = chooseNotes(notes, { subject: 'math', question: '8 + 5 =', knowledgeId: 4 });
    expect([chosen.via, chosen.notes.map((n) => n.id)]).toEqual(['link', [4]]);
    expect(search).not.toHaveBeenCalled();
    chooseNotes(notes, { subject: 'math', question: '8 + 5 =' });
    expect(search).toHaveBeenCalledOnce();
    search.mockRestore();
  });
  it('treats a deleted or other-subject link as no link', () => {
    for (const knowledgeId of [99, 5]) {
      const chosen = chooseNotes(notes, { subject: 'math', question: '8 + 5 =', knowledgeId });
      expect([chosen.via, chosen.notes.map((n) => n.id)]).toEqual(['search', [1]]);
    }
  });
  it('finds 凑十法 for an unlinked 8 + 5, with and without the skill name', () => {
    expect(found('8 + 5 = （ ）', '20以内的进位加法')).toEqual({ via: 'search', ids: [1] });
    expect(found('8 + 5 = （ ）')).toEqual({ via: 'search', ids: [1] });
  });
  it('gives nothing when nothing fits, and searches the same subject only', () => {
    expect(found('45 + 20 = （ ）', '100以内的加减法')).toEqual({ via: 'none', ids: [] });
    expect(found('8 + 5 =', undefined, 'chinese')).toEqual({ via: 'none', ids: [] });
  });
  it('does not let a skill name alone bring a note', () => {
    expect(found('图中有几个？', '凑十法应用')).toEqual({ via: 'none', ids: [] });
  });
  it('adds a second note for a second method of the sum or a second set of choices', () => {
    expect(found('16 − 8 ○ 9', '比大小（>、<、=）').ids.sort()).toEqual([2, 3]);
    expect(found('She ____ tall. (is / are) This is ____ bag. (his / her)', undefined, 'english').ids.sort()).toEqual([5, 6]);
  });
  it('counts small English words only when they are offered as choices', () => {
    expect(found('What colour is the banana?', undefined, 'english').via).toBe('none');
  });
  it('puts an exact topic or skill name first', () => {
    expect(found('认一认', '整时和半时')).toEqual({ via: 'search', ids: [4] });
  });
  it('orders ties the same way whatever order the notes arrive in', () => {
    const twins = [note(7, '凑十', 'a'), note(8, '凑十', 'a', { updated: 1 }), note(9, '凑十', 'a', { updated: 1 })];
    const ids = (list: Entry[]) => chooseNotes(list, { subject: 'math', question: '8+5' }).notes.map((n) => n.id);
    expect(ids(twins)).toEqual([9, 8]);
    expect(ids([...twins].reverse())).toEqual([9, 8]);
  });
});

it('notesFor reads the saved notes', () => {
  const db = openDb(':memory:');
  try {
    saveKnowledge(db, { subject: 'math', topic: '凑十法', note: '先凑成十', state: 'learned' }, false, 1);
    expect(notesFor(db, { subject: 'math', question: '8+5' }).notes.map((n) => n.topic)).toEqual(['凑十法']);
  } finally { db.close(); }
});

it('screenQuestion is what she sees: the sentence, its choices and, for maths, the meaning', () => {
  const q = { sentence: 'This is ___ egg.', meaning: '这是一个鸡蛋。', options: ['a', 'an'] };
  expect(screenQuestion('english', q)).toBe('This is ___ egg. (a / an)');
  expect(screenQuestion('math', { ...q, sentence: 'How many?', options: ['Yes, I am.', 'No'] })).toBe('How many? Yes, I am. No 这是一个鸡蛋。');
});

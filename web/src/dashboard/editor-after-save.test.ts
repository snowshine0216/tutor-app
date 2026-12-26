import { describe, expect, it } from 'vitest';
import type { AttemptRow } from '../api';
import { editorAfterSave } from './editor-after-save';

const row = (id: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-25', source: 'homework', subject: 'math', skill: '加法',
  question: '1 + 1 =', student: '2', correct: '2', right: true, err: '',
});

describe('editor after a save finishes', () => {
  it('PAGE: a finished save leaves the editor of another row open', { meta: { guards: ['R323.9'] } }, () => {
    const rowB = row('b');
    expect(editorAfterSave(rowB, 'a')).toBe(rowB);
  });

  it('PAGE: a finished save closes the editor of the same row', { meta: { guards: ['R323.10'] } }, () => {
    expect(editorAfterSave(row('a'), 'a')).toBeNull();
    expect(editorAfterSave(null, 'a')).toBeNull();
  });
});

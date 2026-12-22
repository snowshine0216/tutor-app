import { describe, it, expect } from 'vitest';
import { captionsReduce, EMPTY, MAX_LINES, type Captions } from './captions';

const run = (evs: Parameters<typeof captionsReduce>[1][], from: Captions = EMPTY) => evs.reduce(captionsReduce, from);

describe('captions (live ASR + reply text)', () => {
  it('child ASR deltas are cumulative: they replace the open line, final closes it', { meta: { guards: ['R3.1'] } }, () => {
    const c = run([
      { type: 'userText', text: '喵老师', final: false },
      { type: 'userText', text: '喵老师，1+1', final: false },
      { type: 'userText', text: '喵老师，1+1等于几？', final: true },
    ]);
    expect(c.lines).toEqual([{ who: 'child', text: '喵老师，1+1等于几？', open: false }]);
  });
  it('a revised partial (punctuation dropped) still replaces — real Doubao sequence', () => {
    const c = run(['喵', '喵老师。', '喵老师', '喵老师一加', '喵老师一加一等于几'].map((text) => ({ type: 'userText' as const, text, final: false })));
    expect(c.lines).toEqual([{ who: 'child', text: '喵老师一加一等于几', open: true }]);
  });
  it('tutor deltas append; done replaces with the full text and counts a turn', () => {
    const c = run([
      { type: 'botText', text: '我们', done: false },
      { type: 'botText', text: '一起数', done: false },
      { type: 'botText', text: '我们一起数一数吧。', done: true },
    ]);
    expect(c.lines).toEqual([{ who: 'tutor', text: '我们一起数一数吧。', open: false }]);
    expect(c.turns).toBe(1);
  });
  it('done with empty text keeps the streamed text', () => {
    const c = run([{ type: 'botText', text: '好', done: false }, { type: 'botText', text: '', done: true }]);
    expect(c.lines[0]).toEqual({ who: 'tutor', text: '好', open: false });
  });
  it('speakers alternate into new lines; barge-in closes the tutor line', () => {
    const c = run([
      { type: 'botText', text: '我们来', done: false },
      { type: 'speechStarted' },
      { type: 'userText', text: '等一下', final: true },
    ]);
    expect(c.lines.map((l) => [l.who, l.open])).toEqual([['tutor', false], ['child', false]]);
  });
  it('keeps only the last lines and ignores unrelated events', () => {
    const many = Array.from({ length: MAX_LINES + 3 }, (_, i) => ({ type: 'userText' as const, text: `q${i}`, final: true }));
    const c = run([...many, { type: 'audioDone' }]);
    expect(c.lines.length).toBe(MAX_LINES);
    expect(c.lines.at(-1)?.text).toBe(`q${MAX_LINES + 2}`);
  });
  it('does not mutate the previous state', () => {
    const a = run([{ type: 'userText', text: 'a', final: false }]);
    const snap = JSON.stringify(a);
    run([{ type: 'userText', text: 'ab', final: true }], a);
    expect(JSON.stringify(a)).toBe(snap);
  });
  it('F6 (R62): a new photo (reset) clears the lines but keeps the turn count for the cost', { meta: { guards: ['R62.3'] } }, () => {
    const c = run([{ type: 'botText', text: 'old sheet', done: true }, { type: 'reset' }]);
    expect(c).toEqual({ lines: [], turns: 1 });
  });
});

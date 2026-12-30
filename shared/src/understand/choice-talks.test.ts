import { describe, expect, it } from 'vitest';
import {
  aAnItem, amIsAreItem, birdsChoiceItem, blankMinusItem, chineseChoiceItem,
} from './__fixtures__/choice-items';
import { startUnderstand, stepUnderstand } from './engine';
import type { UnderstandEvent, UnderstandItem, UnderstandOutput, UnderstandState } from './types';

const FALLBACK = /Let us look at this question\.|我们接着看这一题。|Let us look at this small part\.|我们看这一小句。/;
const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? e.text : '').join(' ');
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);

const afterWords = (item: UnderstandItem) => {
  const start = startUnderstand(item);
  if (!item.keywords.length) return { lines: [said(start)], state: start.state };
  const look = go(start.state, { type: 'child', text: item.subject === 'english' ? 'ok' : '好' });
  const remembered = item.keywords.reduce(
    (acc, word) => {
      const next = go(acc.state, { type: 'child', text: word.meaning });
      return { lines: [...acc.lines, said(next)], state: next.state };
    },
    { lines: [said(start), said(look)], state: look.state },
  );
  return remembered;
};

const finishTalk = (item: UnderstandItem) => {
  const ready = afterWords(item);
  const pending = go(ready.state, { type: 'child', text: item.meaning });
  const done = go(pending.state, { type: 'compared', result: { kind: 'parts', present: item.parts.map((p) => p.id), missing: [] } });
  return { lines: [...ready.lines, said(pending), said(done)], end: done };
};

const expectWholeTalk = (item: UnderstandItem) => {
  const talk = finishTalk(item);
  const all = talk.lines.join('\n');
  expect(all).not.toMatch(FALLBACK);
  expect(talk.end.state.step).toBe('done');
  expect(said(talk.end)).toContain(item.meaning.replace(/[？?]$/, ''));
  expect(said(talk.end)).toMatch(/去写吧|Go and write/);
};

describe('choice talks from tap to end', () => {
  it('keeps the am/is/are talk, including the sentence question that holds is', { meta: { guards: ['R402.1'] } }, () => {
    expectWholeTalk(amIsAreItem());
    const start = startUnderstand(amIsAreItem());
    const look = go(start.state, { type: 'child', text: 'ok' });
    const sentence = go(look.state, { type: 'child', text: '老师' });
    expect(said(sentence)).toMatch(/What is this whole sentence about/);
  });

  it('keeps the a/an talk when orange holds an', { meta: { guards: ['R402.2'] } }, () => {
    expectWholeTalk(aAnItem());
    expect(said(startUnderstand(aAnItem()))).toMatch(/orange/);
  });

  it('keeps a maths choice talk whose answer digit also stands inside 18', { meta: { guards: ['R402.3'] } }, () => {
    expectWholeTalk(birdsChoiceItem());
    expect(said(finishTalk(birdsChoiceItem()).end)).toMatch(/有 18 只鸟/);
  });

  it('keeps the 13 - 8 = □ talk through the printed calculation', { meta: { guards: ['R402.4'] } }, () => {
    expectWholeTalk(blankMinusItem());
  });

  it('keeps a 语文 choice talk through the printed choices', { meta: { guards: ['R402.5'] } }, () => {
    expectWholeTalk(chineseChoiceItem());
  });
});

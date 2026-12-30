import { describe, expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { startUnderstand, stepUnderstand } from './engine';
import { safeLine } from './leak';
import type { UnderstandEvent, UnderstandOutput, UnderstandState } from './types';

const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? `${e.text} ${e.question}` : '').join(' ');
const lastSay = (out: UnderstandOutput) => {
  const line = out.effects.filter((e) => e.kind === 'say').at(-1);
  return line && line.kind === 'say' ? line : undefined;
};
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);

const afterRemember = () => {
  const start = startUnderstand(birdsItem());
  const words = go(start.state, { type: 'child', text: '好' });
  const fly = go(words.state, { type: 'child', text: '飞走' });
  return go(fly.state, { type: 'child', text: '剩下' });
};

describe('HOLD and the spoken last line', () => {
  it('puts the text and its question once on the last spoken line', { meta: { guards: ['R401.1'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '有 13 只鸟，飞走了 5 只' });
    const half = go(pending.state, { type: 'compared', result: { kind: 'parts', present: ['who', 'happens'], missing: ['asks'] } });
    const line = lastSay(half);
    expect(line?.text).toMatch(/有 13 只鸟/);
    expect(line?.text).toMatch(/那它最后问我们什么/);
    expect(line?.text.split('那它最后问我们什么').length).toBe(2);
    const again = go(half.state, { type: 'repeat' });
    expect(lastSay(again)?.text).toBe(line?.text);
  });

  it('praises her retelling in the tutor form and still blocks a verdict about an answer', { meta: { guards: ['R401.2'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '有 13 只鸟，飞走了 5 只' });
    const half = go(pending.state, { type: 'compared', result: { kind: 'parts', present: ['who', 'happens'], missing: ['asks'] } });
    expect(said(half)).toMatch(/对，有 13 只鸟/);
    expect(safeLine('对，有 13 只鸟。那它最后问我们什么？', birdsItem(), '现在看整句话，它在讲什么？'))
      .toBe('对，有 13 只鸟。那它最后问我们什么？');
    expect(safeLine('你说得对。', birdsItem(), '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
    expect(safeLine('答对了。', birdsItem(), '现在看整句话，它在讲什么？')).toBe('现在看整句话，它在讲什么？');
  });
});

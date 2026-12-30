import { describe, expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { startUnderstand, stepUnderstand } from './engine';
import type { UnderstandEvent, UnderstandOutput, UnderstandState } from './types';

const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? `${e.text} ${e.question}` : '').join(' ');
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);

const askLeft = () => {
  const start = startUnderstand(birdsItem());
  const words = go(start.state, { type: 'child', text: '好' });
  return go(words.state, { type: 'child', text: '飞走' });
};

describe('remembered meaning', () => {
  it('does not accept the English word said back', { meta: { guards: ['R401.3'] } }, () => {
    const ask = askLeft();
    expect(said(ask)).toMatch(/left 是什么意思/);
    const back = go(ask.state, { type: 'child', text: 'left' });
    expect(back.state.step).toBe('remember');
    expect(said(back)).toMatch(/left 是什么意思|剩下/);
    expect(said(back)).not.toMatch(/整句话|讲什么/);
  });

  it('does not accept one character that only stands in the meaning', { meta: { guards: ['R401.4'] } }, () => {
    const ask = askLeft();
    const one = go(ask.state, { type: 'child', text: '下' });
    expect(one.state.step).toBe('remember');
    expect(said(one)).not.toMatch(/整句话|讲什么/);
  });

  it('does not accept a denial, and does accept a natural sentence around the meaning', { meta: { guards: ['R401.5'] } }, () => {
    const ask = askLeft();
    const deny = go(ask.state, { type: 'child', text: '不知道是不是剩下' });
    expect(deny.state.step).toBe('remember');
    const ok = go(ask.state, { type: 'child', text: 'left 就是剩下的意思' });
    expect(ok.state.step).toBe('sentence');
  });
});

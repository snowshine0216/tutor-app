import { describe, expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { startUnderstand, stepUnderstand } from './engine';
import { UNDERSTAND_SILENCE_MS, type UnderstandEvent, type UnderstandOutput, type UnderstandState } from './types';

const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? e.text : '').join(' ');
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);
const silent = (state: UnderstandState) => go(state, { type: 'silence', elapsedMs: UNDERSTAND_SILENCE_MS });

describe('silence and turn limits', () => {
  it('stops kindly after three silent prompts in a row and closes the talk', { meta: { guards: ['R402.9'] } }, () => {
    const start = startUnderstand(birdsItem());
    const one = silent(start.state);
    const two = silent(one.state);
    const three = silent(two.state);
    expect(said(one)).toMatch(/我在这儿/);
    expect(said(three)).toMatch(/我在这儿/);
    expect(one.state.step).not.toBe('stopped');
    const rest = silent(three.state);
    expect(said(rest)).toContain('我们先休息一下，想看的时候再点「帮我读懂」。');
    expect(rest.state.step).toBe('stopped');
    expect(rest.effects.some((e) => e.kind === 'end')).toBe(true);
  });

  it('starts the silence count again after any reply', { meta: { guards: ['R402.10'] } }, () => {
    const start = startUnderstand(birdsItem());
    const two = silent(silent(start.state).state);
    const reply = go(two.state, { type: 'child', text: '好' });
    const again = silent(silent(silent(reply.state).state).state);
    expect(again.state.step).not.toBe('stopped');
    expect(said(again)).toMatch(/我在这儿/);
  });

  it('says the English rest line for an English question', { meta: { guards: ['R402.11'] } }, () => {
    const start = startUnderstand(birdsItem({ subject: 'english' }));
    const rest = silent(silent(silent(silent(start.state).state).state).state);
    expect(said(rest)).toMatch(/rest/i);
    expect(rest.state.step).toBe('stopped');
  });

  it('stops after 40 of her turns', { meta: { guards: ['R402.12'] } }, () => {
    const start = startUnderstand(birdsItem());
    const after = Array.from({ length: 40 }).reduce<{ state: UnderstandState; last: UnderstandOutput }>(
      (acc) => {
        const last = go(acc.state, { type: 'child', text: '怎么做' });
        return { state: last.state, last };
      },
      { state: start.state, last: start },
    );
    expect(after.last.state.step).toBe('stopped');
    expect(said(after.last)).toMatch(/休息|停在这里|rest/i);
    const before = Array.from({ length: 39 }).reduce<UnderstandState>((state, _) => go(state, { type: 'child', text: '怎么做' }).state, start.state);
    expect(before.step).not.toBe('stopped');
  });
});

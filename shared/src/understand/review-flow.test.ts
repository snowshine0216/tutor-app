import { describe, expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { startUnderstand, stepUnderstand } from './engine';
import type { UnderstandEvent, UnderstandOutput, UnderstandState } from './types';

const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? `${e.text} ${e.question}` : '').join(' ');
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);

const afterRemember = (item = birdsItem()) => {
  const start = startUnderstand(item);
  if (!item.keywords.length) return start;
  const words = go(start.state, { type: 'child', text: '好' });
  const fly = go(words.state, { type: 'child', text: '飞走' });
  return go(fly.state, { type: 'child', text: '剩下' });
};

const unsureOnce = (state: UnderstandState) => {
  const pending = go(state, { type: 'child', text: '嗯' });
  return go(pending.state, { type: 'compared', result: { kind: 'unsure' } });
};

describe('unsure, hard pieces, explain, language and how', () => {
  it('goes on to tell after two unsure results in a row', { meta: { guards: ['R401.6'] } }, () => {
    const ready = afterRemember();
    const first = unsureOnce(ready.state);
    expect(said(first)).toMatch(/再说一遍|再讲一遍/);
    const second = unsureOnce(first.state);
    expect(second.state.step).toBe('tell');
    expect(said(second)).toMatch(/有 13 只鸟/);
  });

  it('ends kindly with the meaning after any reply in tell', { meta: { guards: ['R401.7'] } }, () => {
    const ready = afterRemember();
    const tell = unsureOnce(unsureOnce(ready.state).state);
    const end = go(tell.state, { type: 'child', text: '嗯嗯' });
    expect(end.state.step).toBe('done');
    expect(said(end)).toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(said(end)).toMatch(/去写吧/);
  });

  it('explains a tapped printed piece with that part and its key words only', { meta: { guards: ['R401.8'] } }, () => {
    const item = birdsItem({
      parts: [
        { id: 'who', text: '有 13 只鸟', from: 'There are 13 birds.' },
        { id: 'happens', text: '飞走了 5 只', from: '5 fly away.' },
        { id: 'asks', text: '还剩几只', from: 'How many are left?' },
      ],
    });
    const ready = afterRemember(item);
    const hard = go(ready.state, { type: 'dont_understand' });
    const tapped = go(hard.state, { type: 'tap', part: 'There are 13 birds.' });
    expect(said(tapped)).toMatch(/有 13 只鸟/);
    expect(said(tapped)).not.toMatch(/我们看这一小句/);
    expect(said(tapped)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(said(tapped)).not.toMatch(/飞走了 5 只/);
  });

  it('asks to explain a word that is not a key word, then asks the same question again', { meta: { guards: ['R401.9'] } }, () => {
    const ask = go(startUnderstand(birdsItem()).state, { type: 'child', text: '好' });
    const word = go(ask.state, { type: 'child', text: 'birds 是什么意思？' });
    expect(word.effects.some((e) => e.kind === 'explain')).toBe(true);
    expect(word.effects.some((e) => e.kind === 'compare')).toBe(false);
    const explained = go(word.state, { type: 'explained', line: 'birds 是鸟。' });
    expect(said(explained)).toMatch(/鸟/);
    expect(said(explained)).toMatch(/left 是什么意思|fly away 是什么意思/);
    expect(explained.state.step).toBe('remember');
  });

  it('treats unmatched free text at the hard step as a word to explain', { meta: { guards: ['R401.10'] } }, () => {
    const ready = afterRemember();
    const hard = go(ready.state, { type: 'dont_understand' });
    const free = go(hard.state, { type: 'child', text: 'birds' });
    expect(free.effects.some((e) => e.kind === 'explain')).toBe(true);
  });

  it('speaks English for an English question and switches to Chinese when she asks in Chinese', { meta: { guards: ['R401.11'] } }, () => {
    const start = startUnderstand(birdsItem({ subject: 'english' }));
    expect(start.state.language).toBe('en');
    expect(said(start)).toMatch(/look at these words/i);
    const ask = go(start.state, { type: 'child', text: 'ok' });
    const zh = go(ask.state, { type: 'child', text: 'left 是什么意思？' });
    expect(zh.state.language).toBe('zh');
    expect(said(zh)).toMatch(/剩下/);
  });

  it('treats 怎么算 and should I add or subtract as 怎么做', { meta: { guards: ['R401.12'] } }, () => {
    const ask = go(startUnderstand(birdsItem()).state, { type: 'child', text: '好' });
    expect(said(go(ask.state, { type: 'child', text: '怎么算' }))).toContain('先试一试，写完我们一起看。');
    expect(said(go(ask.state, { type: 'child', text: '用加法还是减法' }))).toContain('先试一试，写完我们一起看。');
    expect(said(go(ask.state, { type: 'child', text: '怎么写' }))).toContain('先试一试，写完我们一起看。');
    const english = go(startUnderstand(birdsItem({ subject: 'english' })).state, { type: 'child', text: 'ok' });
    expect(said(go(english.state, { type: 'child', text: 'should I add or subtract' }))).toMatch(/Try first|先试一试/);
  });
});

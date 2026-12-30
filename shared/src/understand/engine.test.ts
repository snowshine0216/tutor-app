import { describe, expect, it } from 'vitest';
import { birdsItem } from './__fixtures__/birds';
import { startUnderstand, stepUnderstand } from './engine';
import type { UnderstandEvent, UnderstandOutput, UnderstandState } from './types';

const said = (out: UnderstandOutput) => out.effects.filter((e) => e.kind === 'say').map((e) => e.kind === 'say' ? `${e.text} ${e.question}` : '').join(' ');
const questions = (out: UnderstandOutput) => out.effects.flatMap((e) => e.kind === 'say' && e.question ? [e.question] : []);
const go = (state: UnderstandState, event: UnderstandEvent) => stepUnderstand(state, event);

const afterWords = () => {
  const start = startUnderstand(birdsItem());
  return go(start.state, { type: 'child', text: '好' });
};

const afterRemember = () => {
  const first = afterWords();
  const second = go(first.state, { type: 'child', text: '飞走' });
  return go(second.state, { type: 'child', text: '剩下' });
};

describe('understand engine', () => {
  it('shows the key words first and asks nothing about the sentence yet', { meta: { guards: ['R400.15'] } }, () => {
    const start = startUnderstand(birdsItem());
    expect(start.state.step).toBe('words');
    expect(said(start)).toMatch(/fly away/);
    expect(said(start)).toMatch(/飞走/);
    expect(said(start)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(questions(start)).toHaveLength(1);
  });

  it('starts at the sentence when there are no key words', { meta: { guards: ['R400.16'] } }, () => {
    const start = startUnderstand(birdsItem({ keywords: [] }));
    expect(start.state.step).toBe('sentence');
    expect(said(start)).toMatch(/整句话|讲什么/);
    expect(said(start)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
  });

  it('asks each word once more if she forgets, then goes on', { meta: { guards: ['R400.17'] } }, () => {
    const ask = afterWords();
    expect(ask.state.step).toBe('remember');
    expect(said(ask)).toMatch(/fly away 是什么意思/);
    const forgot = go(ask.state, { type: 'child', text: '不知道' });
    expect(said(forgot)).toMatch(/飞走/);
    expect(said(forgot)).toMatch(/fly away 是什么意思/);
    const again = go(forgot.state, { type: 'child', text: '不知道' });
    expect(said(again)).toMatch(/left 是什么意思/);
  });

  it('asks what the sentence is about after the words', { meta: { guards: ['R400.18'] } }, () => {
    const ready = afterRemember();
    expect(ready.state.step).toBe('sentence');
    expect(said(ready)).toMatch(/整句话|讲什么/);
    expect(said(ready)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
  });

  it('compares her sentence and asks only for the missing part', { meta: { guards: ['R400.19'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '有 13 只鸟，飞走了 5 只' });
    expect(pending.effects.some((e) => e.kind === 'compare')).toBe(true);
    const half = go(pending.state, { type: 'compared', result: { kind: 'parts', present: ['who', 'happens'], missing: ['asks'] } });
    expect(half.state.step).toBe('check');
    expect(said(half)).toMatch(/问我们什么|问什么/);
    expect(said(half)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(questions(half)).toHaveLength(1);
  });

  it('shows the whole meaning only at step 5, then asks her to go and write', { meta: { guards: ['R400.20'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '有鸟，飞走了，问还剩几只' });
    const done = go(pending.state, { type: 'compared', result: { kind: 'parts', present: ['who', 'happens', 'asks'], missing: [] } });
    expect(done.state.step === 'check' || done.state.step === 'done').toBe(true);
    expect(said(done)).toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    const end = done.state.step === 'done' ? done : go(done.state, { type: 'child', text: '还剩几只' });
    expect(said(end)).toMatch(/去写吧/);
    expect(end.state.step).toBe('done');
  });

  it('asks where it is hard, explains only that part, and asks the sentence again', { meta: { guards: ['R400.21'] } }, () => {
    const ready = afterRemember();
    const hard = go(ready.state, { type: 'dont_understand' });
    expect(hard.state.step).toBe('hard');
    expect(said(hard)).toMatch(/哪里看不懂/);
    const tapped = go(hard.state, { type: 'tap', part: 'How many are left?' });
    expect(said(tapped)).toMatch(/剩下|还剩/);
    expect(said(tapped)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(tapped.state.step).toBe('sentence');
    expect(said(tapped)).toMatch(/整句话|讲什么/);
  });

  it('asks where it is hard at most three times, then tells the meaning in short pieces', { meta: { guards: ['R400.22'] } }, () => {
    const ready = afterRemember();
    const once = go(go(ready.state, { type: 'dont_understand' }).state, { type: 'tap', part: 'How many are left?' });
    const twice = go(go(once.state, { type: 'dont_understand' }).state, { type: 'child', text: 'fly away' });
    const thrice = go(go(twice.state, { type: 'dont_understand' }).state, { type: 'tap', part: '5 fly away' });
    const tell = go(thrice.state, { type: 'dont_understand' });
    expect(tell.state.step).toBe('tell');
    expect(said(tell)).toMatch(/有 13 只鸟/);
    expect(said(tell)).toMatch(/飞走了 5 只/);
    expect(said(tell)).toMatch(/还剩几只/);
    expect(said(tell)).toMatch(/自己的话|说一遍/);
  });

  it('asks again kindly when the compare is unsure, and never says she is wrong', { meta: { guards: ['R400.23'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '嗯' });
    const unsure = go(pending.state, { type: 'compared', result: { kind: 'unsure' } });
    expect(said(unsure)).toMatch(/再说一遍|再讲一遍/);
    expect(said(unsure)).not.toMatch(/不对|错了|wrong/i);
    expect(unsure.state.step).toBe('sentence');
  });

  it('keeps 怎么做 and 这个答案对吗 from changing the step', { meta: { guards: ['R400.24'] } }, () => {
    const ask = afterWords();
    const how = go(ask.state, { type: 'child', text: '怎么做' });
    expect(said(how)).toContain('先试一试，写完我们一起看。');
    expect(how.state.step).toBe(ask.state.step);
    const check = go(ask.state, { type: 'child', text: '这个答案对吗' });
    expect(said(check)).toContain('先把这页写完，再去检查作业一起看。');
    expect(check.state.lastQuestion).toBe(ask.state.lastQuestion);
    expect(check.state.step).toBe(ask.state.step);
  });

  it('answers a question about a key word from the key words', { meta: { guards: ['R400.25'] } }, () => {
    const ask = afterWords();
    const word = go(ask.state, { type: 'child', text: 'left 是什么意思？' });
    expect(said(word)).toMatch(/剩下/);
    expect(word.state.step).toBe('remember');
    expect(questions(word)).toHaveLength(1);
  });

  it('repeats, waits on a short silence, and stops', { meta: { guards: ['R400.26'] } }, () => {
    const start = startUnderstand(birdsItem());
    const again = go(start.state, { type: 'repeat' });
    expect(said(again)).toMatch(/fly away/);
    const wait = go(start.state, { type: 'silence', elapsedMs: 1000 });
    expect(wait.effects).toEqual([{ kind: 'wait' }]);
    const stop = go(start.state, { type: 'stop' });
    expect(stop.state.step).toBe('stopped');
    expect(stop.effects.some((e) => e.kind === 'end')).toBe(true);
  });

  it('never lets a spoken line hold the answer, a calculation, or a verdict', { meta: { guards: ['R400.27'] } }, () => {
    const start = startUnderstand(birdsItem());
    expect(said(start)).not.toMatch(/答案是|13\s*[-−]\s*5|对了|错了/);
  });

  it('asks where it is hard when her sentence has none of the parts', { meta: { guards: ['R400.37'] } }, () => {
    const ready = afterRemember();
    const pending = go(ready.state, { type: 'child', text: '不知道' });
    const hard = go(pending.state, { type: 'compared', result: { kind: 'parts', present: [], missing: ['who', 'happens', 'asks'] } });
    expect(hard.state.step).toBe('hard');
    expect(said(hard)).toMatch(/哪里看不懂/);
    expect(said(hard)).not.toContain('有 13 只鸟，飞走了 5 只，还剩几只');
    expect(questions(hard)).toHaveLength(1);
  });

  it('replaces a spoken part that holds a calculation or the answer', { meta: { guards: ['R400.38'] } }, () => {
    const leaky = birdsItem({
      keywords: [],
      parts: [
        { id: 'who', text: '有 13 只鸟' },
        { id: 'happens', text: '13-5=8' },
        { id: 'asks', text: '答案是 8' },
      ],
    });
    const start = startUnderstand(leaky);
    const pending = go(start.state, { type: 'child', text: '有鸟，算出来了' });
    const half = go(pending.state, { type: 'compared', result: { kind: 'parts', present: ['happens', 'asks'], missing: ['who'] } });
    expect(said(half)).not.toMatch(/13\s*[-−]\s*5|答案是 8/);
    expect(said(half)).toMatch(/它在讲谁|讲谁/);
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { IDLE_DICTATION, type DictationSnapshot, type DictationTarget } from './store-types';
import { VoiceBox } from './VoiceBox';

const noop = () => undefined;
const actions = { start: noop, stop: noop, edit: noop, toggleVersion: noop, again: noop, drop: noop, applyInsert: noop };
const diaryTarget: DictationTarget = { kind: 'diary', day: '2026-12-28' };
const noteTarget: DictationTarget = { kind: 'note', day: '2026-12-28', taskId: 't1' };

const render = (target: DictationTarget, over: Partial<DictationSnapshot>) =>
  renderToStaticMarkup(<VoiceBox target={target} state={{ ...IDLE_DICTATION, ...over }} actions={actions} insert={() => 'ok'} />);

describe('VoiceBox markup', () => {
  it('shows listening, waiting and disables other slots while active', () => {
    const listening = render(diaryTarget, { phase: 'listening', target: diaryTarget, elapsedSec: 12 });
    expect(listening).toContain('🔴 正在听……慢慢说');
    expect(listening).toContain('0:12');
    expect(listening).toContain('说完了');
    expect(render(noteTarget, { phase: 'listening', target: diaryTarget })).toContain('disabled=""');
    expect(render(diaryTarget, { phase: 'waiting', target: diaryTarget, autoStopped: true }))
      .toContain('已经说了 2 分钟，先写下来。');
  });

  it('shows mark highlight and toggle only when corrected, and hides trigger for note result', () => {
    const corrected = render(diaryTarget, {
      phase: 'result', target: diaryTarget, heard: '去公圆', fixed: '去公园',
      corrected: true, version: 'fixed', edits: { heard: '去公圆', fixed: '去公园' }, text: '去公园',
    });
    expect(corrected).toContain('改好的字用黄色标出来了');
    expect(corrected).toContain('<mark>园</mark>');
    expect(corrected).toContain('可以自己再改');
    expect(corrected).toContain('放进日记');
    expect(corrected).toContain('用原来听到的');
    expect(corrected).toContain('重说');
    expect(corrected).toContain('不要了');
    const plain = render(noteTarget, {
      phase: 'result', target: noteTarget, heard: '好', fixed: '好',
      corrected: false, version: 'heard', edits: { heard: '好', fixed: '好' }, text: '好',
    });
    expect(plain).not.toContain('改好的字用黄色标出来了');
    expect(plain).not.toContain('用原来听到的');
    expect(plain).toContain('放进备注');
  });
});

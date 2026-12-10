import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseServerEvent, voiceUsage } from './events';

// Real frames recorded by scripts/voice-spike.ts on 2026-12-10 (audio redacted, synthetic TTS speaker).
const lines = readFileSync(new URL('./__fixtures__/spike-session.jsonl', import.meta.url), 'utf8').trim().split('\n');
const events = lines.map(parseServerEvent);

describe('recorded Seeduplex session', () => {
  it('every frame maps to a known kind', () => {
    expect(events.filter((e) => e.kind === 'other').map((e) => e.kind === 'other' && e.type)).toEqual([]);
  });
  it('has a session id', () => {
    expect(events[0]).toMatchObject({ kind: 'session', sessionId: '89131ae8-74e4-4946-9822-2762788d0e1a' });
  });
  it('final user transcripts read the full question', () => {
    const finals = events.flatMap((e) => (e.kind === 'userText' && e.final ? [e.text] : []));
    expect(finals).toEqual(['喵老师，1+1 等于几？', '喵老师，请帮我检查一下我的作业。']);
  });
  it('the homework question triggers check_homework with empty arguments', () => {
    const calls = events.flatMap((e) => (e.kind === 'toolCalls' ? e.calls : []));
    expect(calls).toEqual([{ callId: '7dd17578-53a4-4ad7-87b8-981e6f22d3d2', name: 'check_homework', args: {} }]);
  });
  it('bot reply text is complete in botTextDone', () => {
    const done = events.flatMap((e) => (e.kind === 'botTextDone' ? [e.text] : []));
    expect(done[0]).toBe('宝贝，1+1等于2哦。你可以想想，1个苹果再加上1个苹果，合起来就是2个啦。');
  });
  it('usage per turn splits text, audio and cached tokens', () => {
    const usages = events.flatMap((e) => (e.kind === 'responseDone' && e.usage ? [voiceUsage(e.usage)] : []));
    expect(usages).toEqual([
      { inputText: 2648, inputAudio: 80, cachedText: 0, cachedAudio: 0, outputText: 72, outputAudio: 206 },
      { inputText: 218, inputAudio: 268, cachedText: 2560, cachedAudio: 0, outputText: 140, outputAudio: 361 },
    ]);
  });
});

import { describe, it, expect } from 'vitest';
import { createSpeakHub } from './speak-stream';
import { fakeVoice, FAKE_USAGE } from './fake-provider';
import type { VoiceUsage } from './seeduplex/events';

const runHub = (p: ReturnType<typeof fakeVoice>['provider'], input: { text: string; voice: string; speed: number }, limits?: { firstAudioMs: number; idleAudioMs: number; maxTotalMs: number }) =>
  new Promise<{ pcm: Buffer; usage: VoiceUsage[] }>((resolve, reject) => {
    const chunks: Buffer[] = []; const usage: VoiceUsage[] = [];
    const hub = createSpeakHub(limits ? { limits } : {});
    hub.subscribe(input, p, { onCache: () => undefined, onUsage: (u) => { usage.push(u); } })
      .onChunk((c) => { chunks.push(c); })
      .onEnd(() => resolve({ pcm: Buffer.concat(chunks), usage }))
      .onError(reject);
  });

const waitClosed = async (f: ReturnType<typeof fakeVoice>) => {
  for (let i = 0; i < 50 && f.closed() < 1; i += 1) await new Promise((r) => setTimeout(r, 5));
};

describe('speakText (Doubao read-aloud)', () => {
  it('opens a muted read-aloud session with the chosen voice, speaks the text, returns the audio and usage, closes', async () => {
    const f = fakeVoice();
    const r = await runHub(f.provider, { text: '你第一步算对了！', voice: 'v1', speed: -10 });
    await waitClosed(f);
    expect(f.opened[0]).toMatchObject({ voice: 'v1', speed: -10, muted: true, instructions: expect.stringMatching(/一字不差/) });
    expect(f.said).toEqual(['你第一步算对了！']);
    expect([r.pcm.length, r.usage, f.closed()]).toEqual([960, [FAKE_USAGE], 1]);
  });
  it('times out and still closes the session', async () => {
    const f = fakeVoice({ silent: true });
    await expect(runHub(f.provider, { text: 'x', voice: 'v', speed: 0 }, { firstAudioMs: 30, idleAudioMs: 30, maxTotalMs: 30 })).rejects.toThrow(/timed out/);
    await waitClosed(f);
    expect(f.closed()).toBe(1);
  });
  it('passes a failed open through', async () => {
    await expect(runHub(fakeVoice({ fail: 'no key' }).provider, { text: 'x', voice: 'v', speed: 0 })).rejects.toThrow('no key');
  });
  it('START: finishes on audioDone without waiting for usage', async () => {
    const f = fakeVoice({ pace: (t) => { t.audio(Buffer.alloc(480, 1)); t.done(); } });
    const r = await runHub(f.provider, { text: 'fast', voice: 'v', speed: 0 }, { firstAudioMs: 200, idleAudioMs: 200, maxTotalMs: 200 });
    await waitClosed(f);
    expect([r.pcm.length, r.usage.length, f.closed()]).toEqual([480, 0, 1]);
  });
});

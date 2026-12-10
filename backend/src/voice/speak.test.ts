import { describe, it, expect } from 'vitest';
import { speakText } from './speak';
import { fakeVoice, FAKE_USAGE } from './fake-provider';

describe('speakText (Doubao read-aloud)', () => {
  it('opens a muted read-aloud session with the chosen voice, speaks the text, returns the audio and usage, closes', async () => {
    const f = fakeVoice();
    const r = await speakText(f.provider, { text: '你第一步算对了！', voice: 'v1', speed: -10 });
    expect(f.opened[0]).toMatchObject({ voice: 'v1', speed: -10, muted: true, instructions: expect.stringMatching(/一字不差/) });
    expect(f.said).toEqual(['你第一步算对了！']);
    expect(r.pcm.length).toBe(960);
    expect(r.usage).toEqual([FAKE_USAGE]);
    expect(f.closed()).toBe(1);
  });
  it('times out and still closes the session', async () => {
    const f = fakeVoice({ silent: true });
    await expect(speakText(f.provider, { text: 'x', voice: 'v', speed: 0 }, { timeoutMs: 30 })).rejects.toThrow(/timed out/);
    expect(f.closed()).toBe(1);
  });
  it('passes a failed open through', async () => {
    await expect(speakText(fakeVoice({ fail: 'no key' }).provider, { text: 'x', voice: 'v', speed: 0 })).rejects.toThrow('no key');
  });
});

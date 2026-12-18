// Injected microphone for the Talk journeys (J4, J5). Headless Chrome cannot open a real mic on this Mac, so
// navigator.mediaDevices.getUserMedia returns a WebAudio stream that is silent until the journey plays one of the
// synthetic child lines (qa/fixtures/audio/*.wav) into it. The app's mic code (web/src/audio/mic.ts) runs unchanged.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';

// Chrome's audio clock stays at 0 in headless mode unless audio output is disabled (HANDOFF, T18 notes).
export const MIC_LAUNCH = { launchOptions: { args: ['--disable-audio-output', '--autoplay-policy=no-user-gesture-required'] } };

const INIT = `(() => {
  const ctx = new AudioContext();
  const dest = ctx.createMediaStreamDestination();
  window.__qaMic = {
    lastTracks: [],
    play: async (b64) => {
      await ctx.resume();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(dest);
      await new Promise((done) => { src.onended = done; src.start(); });
    },
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const stream = dest.stream.clone();
    window.__qaMic.lastTracks = stream.getTracks();
    return stream;
  };
})();`;

export const injectMic = async (page: Page): Promise<void> => { await page.addInitScript(INIT); };

const line = (name: string) => readFileSync(fileURLToPath(new URL(`../../fixtures/audio/${name}`, import.meta.url))).toString('base64');

/** The child says one synthetic line into the mic; resolves when the clip has finished playing. */
export const sayLine = async (page: Page, name: string): Promise<void> => {
  await page.evaluate(`window.__qaMic.play(${JSON.stringify(line(name))})`);
};

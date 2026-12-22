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
    tracks: [], // every track generation: { born, ended } in performance.now() ms; ended is null while live
    playbacks: [], // every page read-aloud: { start, end } in ms; end is null until it finished, was paused, failed or cancelled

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
    stream.getTracks().forEach((track) => {
      const rec = { born: performance.now(), ended: null };
      const stop = track.stop.bind(track);
      track.stop = () => { rec.ended ??= performance.now(); stop(); };
      window.__qaMic.tracks.push(rec);
    });
    return stream;
  };
  const begin = () => { const rec = { start: performance.now(), end: null }; window.__qaMic.playbacks.push(rec); return rec; };
  const finish = (recs) => recs.forEach((rec) => { rec.end ??= performance.now(); });
  const open = (recs) => recs.filter((rec) => rec.end === null);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (String(this.src).startsWith('data:')) return play.apply(this, args); // data: is the silent unlock
    this.__qaRecs ??= [];
    if (!this.__qaWired) {
      this.__qaWired = true;
      ['ended', 'pause', 'error', 'abort', 'emptied'].forEach((name) => this.addEventListener(name, () => finish(this.__qaRecs)));
    }
    this.__qaRecs.push(begin()); // a playback ends when it finishes, is paused, fails or is aborted
    return play.apply(this, args);
  };
  const synth = window.speechSynthesis;
  const speak = synth?.speak?.bind(synth);
  const cancel = synth?.cancel?.bind(synth);
  const spoken = [];
  if (speak) synth.speak = (u) => {
    const rec = begin();
    spoken.push(rec);
    ['end', 'error'].forEach((name) => u.addEventListener(name, () => finish([rec])));
    speak(u);
  };
  if (cancel) synth.cancel = () => { finish(open(spoken)); cancel(); };
})();`;

export const injectMic = async (page: Page): Promise<void> => { await page.addInitScript(INIT); };

const line = (name: string) => readFileSync(fileURLToPath(new URL(`../../fixtures/audio/${name}`, import.meta.url))).toString('base64');

/** The child says one synthetic line into the mic; resolves when the clip has finished playing. */
export const sayLine = async (page: Page, name: string): Promise<void> => {
  await page.evaluate(`window.__qaMic.play(${JSON.stringify(line(name))})`);
};

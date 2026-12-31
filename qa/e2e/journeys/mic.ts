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
    playbacks: [], // every page read-aloud: { start, end, webAudio?, chat? } in ms; end is null while active

    play: async (b64) => {
      await ctx.resume();
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(dest);
      await new Promise((done) => { src.onended = done; src.start(); });
    },
    startTone: async (freq = 440, amp = 0.8) => {
      await ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.value = amp;
      osc.connect(gain); gain.connect(dest);
      osc.start();
      return () => { try { osc.stop(); } catch {} gain.disconnect(); osc.disconnect(); };
    },
    burstTone: async (ms = 200, freq = 440, amp = 0.8) => {
      const stop = await window.__qaMic.startTone(freq, amp);
      await new Promise((r) => setTimeout(r, ms));
      stop();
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
  const begin = (extra = {}) => { const rec = { start: performance.now(), end: null, ...extra }; window.__qaMic.playbacks.push(rec); return rec; };
  const finish = (recs) => recs.forEach((rec) => { rec.end ??= performance.now(); });
  const open = (recs) => recs.filter((rec) => rec.end === null);
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    this.__qaRecs ??= [];
    finish(open(this.__qaRecs)); // a new play() (including the data: unlock) replaces any still-open clip
    if (String(this.src).startsWith('data:')) return play.apply(this, args); // data: is the silent unlock
    if (!this.__qaWired) {
      this.__qaWired = true;
      // Changing src queues abort/emptied for the old clip while paused=false; ignore those so the new entry stays open.
      const onStop = () => { if (this.paused || this.ended || this.error) finish(this.__qaRecs); };
      ['ended', 'pause', 'error', 'abort', 'emptied'].forEach((name) => this.addEventListener(name, onStop));
    }
    this.__qaRecs.push(begin()); // a playback ends when it finishes, is paused, fails or is replaced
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
  // Streamed read-aloud (T125): one entry per run of AudioBufferSourceNodes connected to their context's destination.
  const ctxStates = new WeakMap();
  const stateOf = (c) => {
    if (!ctxStates.has(c)) ctxStates.set(c, { live: new Set(), run: null, chat: false, recs: [] });
    return ctxStates.get(c);
  };
  const toDest = new WeakSet();
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (this instanceof AudioBufferSourceNode && destination === this.context.destination) toDest.add(this);
    return origConnect.call(this, destination, ...rest);
  };
  const origMicSrc = AudioContext.prototype.createMediaStreamSource;
  AudioContext.prototype.createMediaStreamSource = function (...args) {
    const st = stateOf(this);
    st.chat = true; st.live.clear(); st.run = null;
    st.recs.forEach((rec) => { rec.chat = true; rec.end ??= performance.now(); });
    return origMicSrc.apply(this, args);
  };
  const finishNode = (node) => {
    const st = stateOf(node.context);
    if (!st.live.delete(node)) return;
    if (!st.live.size && st.run) { st.run.end ??= performance.now(); st.run = null; }
  };
  const origStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const st = stateOf(this.context);
    if (!st.chat && toDest.has(this)) {
      if (!st.run) { st.run = begin({ webAudio: true }); st.recs.push(st.run); }
      st.live.add(this);
      this.addEventListener('ended', () => finishNode(this), { once: true });
    }
    return origStart.apply(this, args);
  };
  const origStop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop = function (...args) {
    finishNode(this);
    return origStop.apply(this, args);
  };
})();`;

export const injectMic = async (page: Page): Promise<void> => { await page.addInitScript(INIT); };

const line = (name: string) => readFileSync(fileURLToPath(new URL(`../../fixtures/audio/${name}`, import.meta.url))).toString('base64');

/** The child says one synthetic line into the mic; resolves when the clip has finished playing. */
export const sayLine = async (page: Page, name: string): Promise<void> => {
  await page.evaluate(`window.__qaMic.play(${JSON.stringify(line(name))})`);
};

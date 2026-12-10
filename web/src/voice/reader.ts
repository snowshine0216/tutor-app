// Who speaks a line: Doubao read-aloud (server WAV) or the browser voice. The latest line always wins;
// if the server fails, the browser voice takes over so the child still hears it.
export type Lang = 'zh' | 'en';
export type ReadAloud = 'doubao' | 'browser';
type Playing = { stop: () => void };

export type ReaderDeps = {
  fetchAudio: (text: string) => Promise<Blob>;
  play: (audio: Blob, onEnd: () => void) => Playing;
  browser: (text: string, lang: Lang, onStart: () => void, onEnd: () => void) => Playing;
};

export type ReadState = 'loading' | 'playing' | 'idle';
const ignore = () => undefined;

export const makeReader = (d: ReaderDeps) => {
  // I/O edge: which request is the latest, what is playing now, and how to end the current line (once).
  let seq = 0;
  let playing: Playing | null = null;
  let endCurrent: () => void = ignore;
  const stopNow = () => { const p = playing; playing = null; p?.stop(); endCurrent(); endCurrent = ignore; };

  return (text: string, lang: Lang, mode: ReadAloud, onStart: () => void, onEnd: () => void, onState: (s: ReadState) => void = ignore): void => {
    const mine = ++seq;
    stopNow();
    if (!text) return;
    let done = false;
    const end = () => { if (!done) { done = true; onState('idle'); onEnd(); } };
    const start = () => { onState('playing'); onStart(); };
    endCurrent = end;
    onState('loading');
    if (mode === 'browser') { playing = d.browser(text, lang, start, end); return; }
    d.fetchAudio(text)
      .then((audio) => { if (mine === seq) { start(); playing = d.play(audio, end); } })
      .catch(() => { if (mine === seq) playing = d.browser(text, lang, start, end); });
  };
};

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

export const makeReader = (d: ReaderDeps) => {
  // I/O edge: which request is the latest, and what is playing now.
  let seq = 0;
  let playing: Playing | null = null;
  const stopNow = () => { const p = playing; playing = null; p?.stop(); };

  return (text: string, lang: Lang, mode: ReadAloud, onStart: () => void, onEnd: () => void): void => {
    const mine = ++seq;
    stopNow();
    if (!text) return;
    if (mode === 'browser') { playing = d.browser(text, lang, onStart, onEnd); return; }
    d.fetchAudio(text)
      .then((audio) => { if (mine === seq) { onStart(); playing = d.play(audio, onEnd); } })
      .catch(() => { if (mine === seq) playing = d.browser(text, lang, onStart, onEnd); });
  };
};

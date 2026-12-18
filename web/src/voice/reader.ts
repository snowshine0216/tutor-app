// Who speaks a line: Doubao read-aloud (server WAV) or the browser voice. The latest line always wins;
// if the server fails (not cancelled), the browser voice takes over so the child still hears it.
export type Lang = 'zh' | 'en';
export type ReadAloud = 'doubao' | 'browser';
type ReadOutcome = 'completed' | 'cancelled' | 'error';
type Playing = { stop: () => void };

export type ReaderDeps = {
  fetchAudio: (text: string, signal?: AbortSignal) => Promise<Blob>;
  play: (audio: Blob, onEnd: () => void, onError?: () => void) => Playing;
  browser: (text: string, lang: Lang, onStart: () => void, onEnd: () => void, onError?: () => void) => Playing;
};

export type ReadState = 'loading' | 'playing' | 'idle';
const ignore = () => undefined;

export const makeReader = (d: ReaderDeps) => {
  // I/O edge: which request is the latest, its abort controller, what is playing now, and how to end the current line (once).
  let seq = 0;
  let playing: Playing | null = null;
  let activeController: AbortController | null = null;
  let endCurrent: (outcome: ReadOutcome) => void = ignore;

  const stopNow = () => {
    const controller = activeController;
    activeController = null;
    controller?.abort();
    const p = playing;
    playing = null;
    const finish = endCurrent;
    endCurrent = ignore;
    finish('cancelled');
    p?.stop();
  };

  return (
    text: string,
    lang: Lang,
    mode: ReadAloud,
    onStart: () => void,
    onEnd: () => void,
    onState: (s: ReadState) => void = ignore,
    onOutcome: (o: ReadOutcome) => void = ignore,
  ): void => {
    const mine = ++seq;
    stopNow();
    if (!text) return;
    let done = false;
    const end = (outcome: ReadOutcome) => {
      if (done) return;
      done = true;
      if (endCurrent === end) endCurrent = ignore;
      if (mine === seq) {
        playing = null;
        activeController = null;
      }
      onState('idle');
      onEnd();
      onOutcome(outcome);
    };
    const start = () => { onState('playing'); onStart(); };
    endCurrent = end;
    onState('loading');
    if (mode === 'browser') { playing = d.browser(text, lang, start, () => end('completed'), () => end('error')); return; }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeController = controller;
    d.fetchAudio(text, controller?.signal)
      .then((audio) => {
        if (mine !== seq || controller?.signal.aborted) return;
        start();
        playing = d.play(audio, () => end('completed'), () => end('error'));
      })
      .catch(() => {
        if (mine !== seq || controller?.signal.aborted) return;
        playing = d.browser(text, lang, start, () => end('completed'), () => end('error'));
      });
  };
};

export const untilAbort = <T>(work: Promise<T>, signal: AbortSignal, fallback: T): Promise<T> => {
  if (signal.aborted) return Promise.resolve(fallback);
  return new Promise((resolve, reject) => {
    const abort = () => resolve(fallback);
    signal.addEventListener('abort', abort, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
};

export const SPEAK_LIMIT_MS = 10_000;

export const beforeSpeechDeadline = async <T>(parent: AbortSignal | undefined, run: (signal: AbortSignal) => Promise<T>, fallback: T, limitMs = SPEAK_LIMIT_MS): Promise<T> => {
  if (limitMs <= 0) return fallback;
  const deadline = new AbortController();
  const signal = parent ? AbortSignal.any([parent, deadline.signal]) : deadline.signal;
  if (signal.aborted) return fallback;
  const timer = setTimeout(() => deadline.abort(), limitMs);
  try {
    return await untilAbort(run(signal), signal, fallback);
  } finally {
    clearTimeout(timer);
  }
};

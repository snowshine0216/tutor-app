export const HEALTH_AFTER_START_MS = 60_000;
export const HEALTH_REQUEST_MS = 2_000;
export const IDLE_HEALTH_MS = 5_000;

export const waitUntil = async (ok: () => Promise<boolean>, tries: number, pause: () => Promise<void>): Promise<boolean> => {
  for (let n = 0; n < tries; n += 1) {
    if (await ok()) return true;
    await pause();
  }
  return false;
};

type HealthFetch = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; json: () => Promise<{ ok?: boolean }> }>;

const timed = async <T>(work: Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); });
  try { return await Promise.race([work, limit]); }
  finally { if (timer) clearTimeout(timer); }
};

export const fetchHealth = async (port: number, timeoutMs: number, fetcher: HealthFetch = fetch as HealthFetch): Promise<boolean> => {
  const ctrl = new AbortController();
  try {
    const res = await timed(fetcher(`http://127.0.0.1:${port}/api/health`, { signal: ctrl.signal }), timeoutMs);
    const body = await res.json();
    return res.ok && body.ok === true;
  } catch { return false; }
  finally { ctrl.abort(); }
};

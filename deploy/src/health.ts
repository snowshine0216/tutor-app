export const HEALTH_AFTER_START_MS = 60_000;
export const HEALTH_REQUEST_MS = 2_000;
export const IDLE_HEALTH_MS = 5_000;

export const waitUntil = async (ok: () => Promise<boolean>, limitMs: number, pause: () => Promise<void>): Promise<boolean> => {
  const deadline = Date.now() + limitMs;
  while (Date.now() < deadline) {
    if (await ok()) return true;
    if (Date.now() >= deadline) break;
    await pause();
  }
  return Date.now() < deadline ? ok() : false;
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
    const request = async (): Promise<boolean> => {
      const res = await fetcher(`http://127.0.0.1:${port}/api/health`, { signal: ctrl.signal });
      return res.ok && (await res.json()).ok === true;
    };
    return await timed(request(), timeoutMs);
  } catch { return false; }
  finally { ctrl.abort(); }
};

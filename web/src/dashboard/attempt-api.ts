import { ApiError, call, type AttemptRow } from '../api';

const NETWORK_ERROR_ZH = '连不上，请再试一次。';

export const isDefinitelyNotStored = (err: unknown): boolean =>
  err instanceof ApiError && err.status >= 400 && err.status < 500;

export const friendlyError = (err: unknown, fallback = '保存失败，请重试。'): string => {
  if (err instanceof TypeError) return NETWORK_ERROR_ZH;
  if (err instanceof ApiError) return err.message || fallback;
  if (err instanceof Error && /failed to fetch|load failed|network\s?error|fetch failed/i.test(err.message)) return NETWORK_ERROR_ZH;
  return err instanceof Error && err.message ? err.message : fallback;
};

export const getAttempt = (id: string) =>
  call<AttemptRow & { topics?: number[] }>(`/api/attempts/${encodeURIComponent(id)}`);

export const patchAttempt = (id: string, body: Record<string, unknown>) =>
  call<{ saved: 1 }>(`/api/attempts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

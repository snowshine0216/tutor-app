// Abandoned staging expires: a staged crop that no attempt linked within the window is dropped (pure, clock injected).
export const STAGING_TTL_MS = 30 * 60 * 1000;

export const expiresAt = (createdMs: number, ttlMs = STAGING_TTL_MS): number => createdMs + ttlMs;

export const isExpired = (createdMs: number, nowMs: number, ttlMs = STAGING_TTL_MS): boolean => nowMs >= expiresAt(createdMs, ttlMs);

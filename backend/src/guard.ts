// The API has no login and spends money, so only this Mac (and the Vite dev proxy) and the tailnet name from
// `tailscale serve` may use it. Checking Host stops DNS rebinding; checking Origin stops other web pages
// (fetch, form posts and WebSockets all carry the page's Origin).
const ALLOWED = (hostname: string) =>
  ['localhost', '127.0.0.1', '::1'].includes(hostname) || hostname.endsWith('.ts.net');

const hostnameOf = (hostHeader: string): string => {
  const v6 = hostHeader.match(/^\[([^\]]+)\]/);
  return (v6 ? v6[1] : hostHeader.split(':')[0]).toLowerCase();
};

const originHostname = (origin: string): string | null => {
  try { return new URL(origin).hostname.replace(/^\[|\]$/g, '').toLowerCase(); } catch { return null; }
};

export const allowedRequest = (h: { host?: string; origin?: string }): boolean => {
  if (!h.host || !ALLOWED(hostnameOf(h.host))) return false;
  if (h.origin === undefined) return true;
  const o = originHostname(h.origin);
  return o !== null && ALLOWED(o);
};

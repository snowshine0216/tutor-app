// The API has no login and spends money, so only this Mac (and the Vite dev proxy) and the tailnet name from
// `tailscale serve` may use it. Checking Host stops DNS rebinding; checking Origin stops other web pages
// (fetch, form posts and WebSockets all carry the page's Origin). TUTOR_PUBLIC_HOST adds one exact public name.
const ALLOWED = (hostname: string) =>
  ['localhost', '127.0.0.1', '::1'].includes(hostname) || hostname.endsWith('.ts.net');

const hostnameOf = (hostHeader: string): string => {
  const v6 = hostHeader.match(/^\[([^\]]+)\]/);
  return (v6 ? v6[1] : hostHeader.split(':')[0]).toLowerCase();
};

const originParts = (origin: string): { hostname: string; protocol: string } | null => {
  try {
    const url = new URL(origin);
    return { hostname: url.hostname.replace(/^\[|\]$/g, '').toLowerCase(), protocol: url.protocol };
  } catch { return null; }
};

const hostAllowed = (hostname: string, publicHost?: string): boolean =>
  ALLOWED(hostname) || (publicHost !== undefined && hostname === publicHost);

const originAllowed = (origin: string, publicHost?: string): boolean => {
  const parts = originParts(origin);
  if (!parts) return false;
  if (ALLOWED(parts.hostname)) return true;
  return publicHost !== undefined && parts.hostname === publicHost && parts.protocol === 'https:';
};

export const allowedRequest = (h: { host?: string; origin?: string }, publicHost?: string): boolean => {
  if (!h.host) return false;
  const hostname = hostnameOf(h.host);
  if (!hostAllowed(hostname, publicHost)) return false;
  if (h.origin === undefined) return true;
  if (hostname === publicHost) return h.origin.toLowerCase() === `https://${publicHost}`;
  return originAllowed(h.origin, publicHost);
};

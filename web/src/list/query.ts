// Filters and page of a parent list live in the URL (D34), so refresh and back keep them. Pure.
export type Query = Readonly<Record<string, string>>;

export const readQuery = (sp: URLSearchParams, keys: readonly string[]): Query =>
  Object.fromEntries(keys.flatMap((k) => { const v = sp.get(k); return v ? [[k, v]] : []; }));

const without = (q: Query, ...keys: string[]): Query => Object.fromEntries(Object.entries(q).filter(([k]) => !keys.includes(k)));

export const setFilter = (q: Query, key: string, value: string, reset: readonly string[] = []): Query =>
  (value ? { ...without(q, 'page', ...reset), [key]: value } : without(q, 'page', key, ...reset));

export const setPage = (q: Query, page: number, key = 'page'): Query => (page <= 1 ? without(q, key) : { ...q, [key]: String(page) });
export const pageOf = (q: Query, key = 'page'): number => Math.max(1, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(q[key])) || 1));
export const pageCount = (total: number, size: number): number => Math.max(1, Math.ceil(total / size));
export const toSearch = (q: Query): string => new URLSearchParams(q as Record<string, string>).toString();

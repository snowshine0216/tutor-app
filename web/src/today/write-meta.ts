export type WriteMeta = { writer: string; seq: number; baseNote?: string; ownNotes?: string[] };
export type MetaProvider = ((baseNote?: string) => WriteMeta) & { rotate?: () => void };

const WRITER_KEY = 'miao.today.writer';
const SEQ_KEY = 'miao.today.seq';

export const newClientUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const hex = (n: number) => Math.floor(Math.random() * (16 ** n)).toString(16).padStart(n, '0');
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
};

const readStorage = (key: string): string | null => {
  try { return typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null; }
  catch { return null; }
};

const writeStorage = (key: string, value: string): void => {
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value); }
  catch { /* ignore storage restrictions */ }
};

const fallback = { writer: '', seq: 0 };

const sessionWriter = (): string => {
  const stored = readStorage(WRITER_KEY);
  if (stored) return stored;
  if (!fallback.writer) fallback.writer = newClientUuid();
  writeStorage(WRITER_KEY, fallback.writer);
  return fallback.writer;
};

const nextSessionSeq = (): number => {
  const stored = Number(readStorage(SEQ_KEY) ?? '0');
  const next = Math.max(Number.isFinite(stored) ? Math.floor(stored) : 0, fallback.seq) + 1;
  fallback.seq = next;
  writeStorage(SEQ_KEY, String(next));
  return next;
};

const rotateSessionWriter = (): void => {
  fallback.writer = newClientUuid();
  fallback.seq = 0;
  writeStorage(WRITER_KEY, fallback.writer);
  writeStorage(SEQ_KEY, '0');
};

export const sessionWriteMeta: MetaProvider = Object.assign(
  (baseNote?: string): WriteMeta => ({
    writer: sessionWriter(),
    seq: nextSessionSeq(),
    ...(baseNote !== undefined ? { baseNote } : {}),
  }),
  { rotate: rotateSessionWriter },
);

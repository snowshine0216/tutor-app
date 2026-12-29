type DiaryRow = { day: string; text: string; version: number };
export type DiaryRange = { days: DiaryRow[] };
export type DiaryPutBody = { text: string; base: number; writer: string; seq: number };
export type DiaryPutReply = DiaryRow & { merged: boolean; other?: string };
type DiaryConflict = { code: 'too_long'; text: string; version: number };

const KEEPALIVE_MAX_BYTES = 60_000;
const encoder = new TextEncoder();

export const canKeepalive = (serializedBody: string): boolean =>
  encoder.encode(serializedBody).length < KEEPALIVE_MAX_BYTES;

export class DiaryRequestError extends Error {
  constructor(readonly status: number, readonly conflict?: DiaryConflict) {
    super('Diary request failed');
  }
}

const parseJson = async <T,>(response: Response): Promise<T> => {
  if (response.ok) return response.json() as Promise<T>;
  if (response.status === 409) {
    const body = await response.json().catch(() => null) as Partial<DiaryConflict> | null;
    if (body?.code === 'too_long' && typeof body.text === 'string' && typeof body.version === 'number') {
      throw new DiaryRequestError(409, { code: 'too_long', text: body.text, version: body.version });
    }
  }
  throw new DiaryRequestError(response.status);
};

export const getDiary = async (from: string, to: string): Promise<DiaryRange> =>
  parseJson<DiaryRange>(await fetch(`/api/diary?${new URLSearchParams({ from, to })}`));

export const putDiary = async (
  day: string,
  body: DiaryPutBody,
  opts?: { keepalive?: boolean },
): Promise<DiaryPutReply> => {
  const payload = JSON.stringify(body);
  return parseJson<DiaryPutReply>(await fetch(`/api/diary/${day}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: payload,
    keepalive: Boolean(opts?.keepalive && canKeepalive(payload)),
  }));
};

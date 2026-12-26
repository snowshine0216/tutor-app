import { afterEach, expect, it, vi } from 'vitest';
import { ApiError, gradePhoto, readPhoto } from './api';
import { gradeForTool } from './talk/ToolPanels';
import { heldStatus } from './talk/held';

const photo = { base64: 'synthetic', mime: 'image/png', dataUrl: '' };
const grade = () => gradePhoto({ image: photo.base64, mime: photo.mime, subject: 'auto' });
const read = () => readPhoto(photo, '');
vi.mock('./photo', () => ({ shrinkPhoto: async () => photo }));

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('the read and grade clients decode whitespace and failedStatus through the shared JSON caller', { meta: { guards: ['R351.1'] } }, async () => {
  const body = { failedStatus: 504, code: 'timeout' };
  vi.stubGlobal('fetch', vi.fn(async () => new Response('  ' + JSON.stringify(body))));
  await expect(read()).rejects.toMatchObject({ status: 504, body });
  await expect(grade()).rejects.toMatchObject({ status: 504, body });
});

it('both photo calls abort the response body at 170 seconds', { meta: { guards: ['R351.2'] } }, async () => {
  vi.useFakeTimers();
  const signals: (AbortSignal | undefined | null)[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_path: string, init: RequestInit) => {
    signals.push(init.signal);
    return new Response(new ReadableStream({
      start: (controller) => init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason)),
    }));
  }));
  const settled = Promise.allSettled([read(), grade()]);
  await vi.advanceTimersByTimeAsync(169_999);
  const before = signals.map(signal => signal?.aborted);
  await vi.advanceTimersByTimeAsync(1);
  expect(before).toEqual([false, false]);
  expect(signals.map(signal => signal?.aborted)).toEqual([true, true]);
  expect(await settled).toEqual(Array(2).fill({ status: 'rejected', reason: expect.objectContaining({ name: 'TimeoutError' }) }));
});

it('Talk reports API causes without blaming the photo for a backend or provider failure', { meta: { guards: ['R352.1'] } }, async () => {
  const cases = [['bad_reply', '喵老师这次没读好，照片没问题，请再试一次'], ['timeout', '超时'],
    ['provider_error', '服务'], ['provider_unavailable', 'QWEN_API_KEY'], ['no_items', '照片'], ['unreadable', '照片']];
  for (const [code, message] of cases) {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ code, missing: 'QWEN_API_KEY' }), { status: 502 })));
    const result = await gradeForTool({} as File);
    if (result.ok) throw new ApiError(502, { code });
    const shown = heldStatus({ state: 'failed', reason: result.reason });
    expect(shown).toContain(message);
    if (code !== 'no_items' && code !== 'unreadable') expect(shown).not.toMatch(/没看清|再拍一张/);
  }
});

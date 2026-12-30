import { PHOTO_CLIENT_MS, PHOTO_SERVER_MS } from '@tutor/shared';
import { afterEach, expect, it, vi } from 'vitest';
import { gradePhoto, readPhoto } from './api';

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

it('G4: both clients accept a reply arriving after the previous cutoff but within the server budget', { meta: { guards: ['R354.4'] } }, async () => {
  expect(PHOTO_CLIENT_MS).toBeGreaterThan(PHOTO_SERVER_MS);
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn((_path: string, { signal }: RequestInit) => new Promise((resolve, reject) => {
    setTimeout(() => resolve(new Response('{"ready":true}')), 145_000);
    signal?.addEventListener('abort', () => reject(signal.reason));
  })));
  const results = Promise.allSettled([read(), grade()]);
  await vi.advanceTimersByTimeAsync(145_000);
  expect(await results).toEqual(Array(2).fill({ status: 'fulfilled', value: { ready: true } }));
});

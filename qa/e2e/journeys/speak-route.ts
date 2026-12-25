// Speak-route helpers for J11 read-aloud journeys: pins /api/speak to saved (x-cache: hit) or streamed (x-cache: miss),
// and optionally serves a long audible 24 kHz mono 16-bit WAV for one request so a tap can reliably land mid-playback.
import type { Page, Route } from '@playwright/test';

export type SpeakMode = 'saved' | 'streamed';
export type SpeakRoute = { longOnceFor: (text: string) => void };

const LONG_SECONDS = 20;
const SAMPLE_RATE = 24_000;
const CHANNELS = 1;
const BITS_PER_SAMPLE = 16;

const wavHeader = (pcmBytes: number, sampleRate: number): Buffer => {
  const h = Buffer.alloc(44);
  const align = (CHANNELS * BITS_PER_SAMPLE) / 8;
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcmBytes, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(CHANNELS, 22);
  h.writeUInt32LE(sampleRate, 24); h.writeUInt32LE(sampleRate * align, 28);
  h.writeUInt16LE(align, 32); h.writeUInt16LE(BITS_PER_SAMPLE, 34);
  h.write('data', 36); h.writeUInt32LE(pcmBytes, 40);
  return h;
};

/** Valid 24 kHz mono 16-bit PCM WAV with an audible 440 Hz sine wave. */
export const makeLongWav = (): Buffer => {
  const frames = LONG_SECONDS * SAMPLE_RATE;
  const pcm = Buffer.alloc(frames * 2);
  const phase = (2 * Math.PI * 440) / SAMPLE_RATE;
  for (let i = 0; i < frames; i += 1) {
    pcm.writeInt16LE(Math.round(Math.sin(i * phase) * 8000), i * 2);
  }
  return Buffer.concat([wavHeader(pcm.length, SAMPLE_RATE), pcm]);
};

const fulfillStreamed = async (route: Route) => {
  const response = await route.fetch();
  const body = await response.body();
  const { 'content-length': _len, ...rest } = response.headers();
  await route.fulfill({ status: response.status(), headers: { ...rest, 'x-cache': 'miss' }, body });
};

const fulfillSaved = async (route: Route) => {
  let response = await route.fetch();
  for (let i = 0; i < 6 && response.headers()['x-cache'] !== 'hit'; i += 1) {
    await response.body();
    await response.dispose();
    response = await route.fetch();
  }
  if (response.headers()['x-cache'] !== 'hit') {
    const got = response.headers()['x-cache'] ?? 'none';
    await response.dispose();
    throw new Error(`expected /api/speak to return x-cache: hit within 6 tries, got ${got}`);
  }
  await route.fulfill({ response });
};

const fulfillLong = async (route: Route, mode: SpeakMode, body: Buffer) => {
  const headers: Record<string, string> = mode === 'saved'
    ? { 'content-type': 'audio/wav', 'x-cache': 'hit', 'content-length': String(body.length) }
    : { 'content-type': 'audio/wav', 'x-cache': 'miss' };
  await route.fulfill({ status: 200, headers, body });
};

const matchesText = (route: Route, target: string): boolean => {
  try {
    const body = route.request().postDataJSON() as { text?: unknown } | null;
    return typeof body?.text === 'string' && body.text.includes(target);
  } catch {
    return false;
  }
};

export const routeSpeakMode = async (page: Page, mode: SpeakMode): Promise<SpeakRoute> => {
  let pending: string | null = null;
  let cachedLong: Buffer | null = null;
  await page.route('**/api/speak', (route) => {
    if (pending !== null && matchesText(route, pending)) {
      pending = null;
      cachedLong ??= makeLongWav();
      return fulfillLong(route, mode, cachedLong);
    }
    return mode === 'streamed' ? fulfillStreamed(route) : fulfillSaved(route);
  });
  return { longOnceFor: (text: string) => { pending = text; } };
};

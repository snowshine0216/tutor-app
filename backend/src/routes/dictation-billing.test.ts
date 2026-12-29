import { expect, it, vi } from 'vitest';
import { qwenSpeechProvider } from '../dictation/speech';
import { makeDictationApp, wavBase64 } from './dictation-test-helpers';

const checkUnbilledFailure = async (fetch: typeof globalThis.fetch, error: string) => {
  const provider = qwenSpeechProvider({ apiKey: 'fixture', fetch });
  const s = await makeDictationApp({ speech: () => provider });
  try {
    const res = await s.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
    expect([res.statusCode, res.json().code]).toEqual([502, 'speech_failed']);
    expect(s.db.prepare('SELECT purpose, ok, cost, currency, error, meta FROM usage').all()).toEqual([{
      purpose: 'dictation', ok: 0, cost: 0, currency: 'CNY', error, meta: '{"private":true}',
    }]);
  } finally { await s.close(); }
};

it('records refused speech keys and network failures at zero cost without an unpriced mark', { meta: { guards: ['R383.23'] } }, async () => {
  const refused = vi.fn(async () => new Response('unauthorized', { status: 401 }));
  const disconnected = vi.fn(async () => { throw new TypeError('connection refused'); });
  await checkUnbilledFailure(refused, 'speech_http_401');
  await checkUnbilledFailure(disconnected, 'speech_network');
  expect(refused).toHaveBeenCalledTimes(1);
  expect(disconnected).toHaveBeenCalledTimes(1);
});

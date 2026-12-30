import { expect, it, vi } from 'vitest';
import { tapListen } from './read-tap';

it('stops the tutor line before a reading tap, so a preparing talk does not swallow it', { meta: { guards: ['R404.33'] } }, () => {
  const tutor = { stopSpeech: vi.fn(), say: vi.fn() };
  tapListen(tutor, 'Hello', { speak: true, lang: 'en', key: 'read:en:Hello' });
  expect(tutor.stopSpeech).toHaveBeenCalledOnce();
  expect(tutor.say).toHaveBeenCalledWith('Hello', { speak: true, lang: 'en', key: 'read:en:Hello' });
  expect(tutor.stopSpeech.mock.invocationCallOrder[0]).toBeLessThan(tutor.say.mock.invocationCallOrder[0]);
});

import { expect, it, vi } from 'vitest';

const opened: Array<{ close: () => void; connect: () => void }> = [];

vi.mock('../check/check-mic', () => ({
  beginCheckMic: () => {
    const mic = { close: () => undefined, connect: () => undefined };
    opened.push(mic);
    return mic;
  },
}));

it('opens a new microphone on 再试一次, as the teaching talk does', { meta: { guards: ['R402.14'] } }, async () => {
  const { openUnderstandMic } = await import('./understand-open-mic');
  const first = { close: () => undefined, connect: () => undefined };
  first.close();
  const again = openUnderstandMic();
  expect(again).not.toBe(first);
  expect(opened).toContain(again);
});

import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';
import { openTalkMic, type TalkMic } from '../voice/talk-mic';
import { openSelection } from './open-selection';

vi.mock('../voice/talk-mic', () => ({ openTalkMic: vi.fn(() => ({ retire: vi.fn() })) }));
vi.mock('./check-mic', () => ({ beginCheckMic: vi.fn(() => ({ close: vi.fn() })) }));

beforeEach(() => { vi.clearAllMocks(); });

it('opens one microphone during the tap itself, not in a state updater, and retires the old one', { meta: { guards: ['R409.4'] } }, () => {
  const first = openSelection(undefined, 0, true);
  expect(openTalkMic).toHaveBeenCalledTimes(1);
  expect(first).toMatchObject({ index: 0, key: 1, talkMic: expect.anything() });
  const second = openSelection(first, 2, true);
  expect(openTalkMic).toHaveBeenCalledTimes(2);
  expect((first.talkMic as TalkMic).retire).toHaveBeenCalledTimes(1);
  expect(second).toMatchObject({ index: 2, key: 2 });
  const page = readFileSync(new URL('./Items.tsx', import.meta.url), 'utf8');
  expect(page).toContain('select(openSelection(');
  expect(page).not.toMatch(/=>\s*openSelection\(/);
});

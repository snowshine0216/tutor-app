import { expect, it } from 'vitest';
import { nextTalk } from './talk-slot';

it('gives each 帮我读懂 opening a new talk so the chat starts empty', { meta: { guards: ['R404.34'] } }, () => {
  const first = nextTalk(1, 0);
  const again = nextTalk(1, first.opened);
  expect(again.opened).toBeGreaterThan(first.opened);
  expect(`${again.n}:${again.opened}`).not.toBe(`${first.n}:${first.opened}`);
});

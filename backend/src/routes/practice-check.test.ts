import { expect, it } from 'vitest';
import { plan, world } from './check-talk-fixture';

const markedCheck = async () => {
  const w = await world([plan]);
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const promptFor = async (payload: object) => {
    const before = w.provider.calls.length;
    await w.app.inject({ method: 'POST', url: '/api/practice', payload: { subject: 'math', skill: '减法', ...payload } });
    expect(w.provider.calls.length).toBeGreaterThan(before);
    return w.provider.calls[before].prompt;
  };
  return { checkId, promptFor };
};

it('practice from a check gets the right answer from the server, because the page never has it', { meta: { guards: ['R371.34'] } }, async () => {
  const { checkId, promptFor } = await markedCheck();
  const sent = { question: '13 - 8 = □', student: '6' };
  const known = await promptFor({ ...sent, correct: '5' });
  expect(await promptFor(sent)).not.toBe(known);
  expect(await promptFor({ ...sent, checkId, checkItem: 0 })).toBe(known);
});

it('mistakes filled in from a check do not turn a request into practice of chosen mistakes', { meta: { guards: ['R371.35'] } }, async () => {
  const { checkId, promptFor } = await markedCheck();
  const filled = await promptFor({ checkId });
  expect(filled).toContain('13 - 8');
  expect(await promptFor({ checkId, count: 6 })).toBe(filled);
});

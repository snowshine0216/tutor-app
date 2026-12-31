import { expect, it } from 'vitest';
import { done, setup } from './learning-support';
import { make } from './reading-notes-fixtures';

const items = [{ question: '8 + 5 = ?', student: '12', correct: '13', skill: '加法' }];
const pick = '{"items":[{"i":0,"notes":[1]}]}';
const explanation = '{"items":[{"i":0,"explain_zh":"先凑十。"}]}';

// T156 adds the maths hint rule to the check snapshot. Every other byte is still pinned.
it('ASK: the check explanation prompt keeps its original bytes', { meta: { guards: ['R341.16'] } }, async () => {
  const h = await setup([pick, explanation]);
  try {
    await h.post('/api/knowledge', make);
    expect((await h.post('/api/explain', { worksheetId: 'check', subject: 'math', items })).statusCode).toBe(200);
    expect(h.provider.calls[1].prompt).toMatchSnapshot('check prompt');
  } finally { await done(h.app, h.db); }
});

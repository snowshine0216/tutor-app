import { resolveProfile } from '@tutor/shared';
import { expect, it } from 'vitest';
import { OFF } from '../figures/feature';
import { testConfig } from '../test-config';
import { done, setup } from './learning-support';
import { make } from './reading-notes-fixtures';
import { sheetExplainer } from './sheet-explain';

const items = [{ question: '8 + 5 = ?', student: '12', correct: '13', skill: '加法' }];
const pick = '{"items":[{"i":0,"notes":[1]}]}';
const explanation = '{"items":[{"i":0,"explain_zh":"先凑十。"}]}';

// T156 adds the maths hint rule to both snapshots. Every other byte is still pinned.
it('ASK: the check and background explanation prompts keep their original bytes', { meta: { guards: ['R341.16'] } }, async () => {
  const h = await setup([pick, explanation, pick, explanation]);
  try {
    await h.post('/api/knowledge', make);
    expect((await h.post('/api/explain', { worksheetId: 'check', subject: 'math', items })).statusCode).toBe(200);
    const deps = { db: h.db, config: testConfig(), figures: OFF, pickBrain: () => ({ missing: 'test' }),
      brainFor: () => ({ provider: h.provider, effort: 'off' as const }) };
    await sheetExplainer(deps, new Map(), resolveProfile())('math', items, 'background');
    expect(h.provider.calls[1].prompt).toMatchSnapshot('check prompt');
    expect(h.provider.calls[3].prompt).toMatchSnapshot('background prompt');
  } finally { await done(h.app, h.db); }
});

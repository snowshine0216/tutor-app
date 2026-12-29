import { expect, it } from 'vitest';
import { GRADE_1 } from '@tutor/shared';
import { openDb } from '../store/db';
import { speechStub, wavBase64 } from './dictation-test-helpers';
import { setupProfileServer, TEST_PACK } from './learner-profile-fixtures';

it('FLOW: the voice-to-text correction names the grade set in 设置, and only the grade', { meta: { guards: ['R364.39'] } }, async () => {
  const h = await setupProfileServer(Array(2).fill('{"text":"今天去公园"}'), { gradePacks: [GRADE_1, TEST_PACK], speech: () => speechStub('今天去公圆') });
  const dictate = () => h.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
  try {
    expect((await dictate()).json()).toMatchObject({ text: '今天去公园', corrected: true });
    expect(h.provider.calls.at(-1)?.prompt).toMatch(/^你是小学一年级孩子的语音转写校对助手。/);
    await h.app.inject({ method: 'PUT', url: '/api/settings', payload: { grade: 'g-test', age: 9, textbook: '北师大版', learnerNote: '喜欢积木' } });
    await dictate();
    const prompt = h.provider.calls.at(-1)?.prompt ?? '';
    expect(prompt).toMatch(/^你是小学测试年级孩子的语音转写校对助手。/);
    ['一年级', '喜欢积木', '北师大版'].forEach((s) => expect(prompt).not.toContain(s));
  } finally { await h.app.close(); }
});

it('FLOW: unreadable settings do not lose what she said', { meta: { guards: ['R364.40'] } }, async () => {
  const db = openDb(':memory:');
  const h = await setupProfileServer(['{"text":"今天去公园"}'], { db, speech: () => speechStub('今天去公圆') });
  try {
    db.exec('ALTER TABLE settings RENAME TO settings_away');
    const r = await h.app.inject({ method: 'POST', url: '/api/dictation', payload: { audio: wavBase64(1) } });
    expect([r.statusCode, r.json()]).toEqual([200, { heard: '今天去公圆', text: '今天去公园', corrected: true }]);
  } finally { await h.app.close(); }
});

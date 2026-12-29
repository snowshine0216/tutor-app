import { describe, expect, it } from 'vitest';
import { GRADE_1 } from '@tutor/shared';
import { openVoice, seedNote, setupProfileServer, TEST_PACK, type ProfileHarness } from './learner-profile-fixtures';

const practiceReply = JSON.stringify({
  tip: { zh: '方法', examples: ['1+1=2'], mistake: '错' },
  items: [{ level: 1, q_zh: '1 + 1 = ?', q_en: '1 + 1 = ?', answer: '2', check: { kind: 'arith', expr: '1+1' }, choices: [], hint_zh: '再加一个？', hint_en: 'One more?' }],
});
const pickReply = JSON.stringify({ items: [{ i: 0, notes: [] }] });
const explainReply = JSON.stringify({ items: [{ i: 0, explain_zh: '先算十。', hint_zh: '怎么凑十？' }] });
const readTwoReply = JSON.stringify({
  subject: 'math', visibleLabels: ['1', '2'], points: [],
  questions: [
    { label: '1', kind: 'fill', sentence: '3 + 4 = ?', options: [], meaning: '问 3 加 4', prompt: '先想一想？', answer: '7', check: { kind: 'arith', expr: '3+4' } },
    { label: '2', kind: 'fill', sentence: '5 + 2 = ?', options: [], meaning: '问 5 加 2', prompt: '再算一算？', answer: '7', check: { kind: 'arith', expr: '5+2' } },
  ],
});
const askReply = JSON.stringify({ reply: '先看题目在问什么？' });

const waitFor = async (check: () => boolean, ms = 1200) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error('timed out waiting for async voice/tool result');
};

const toolOutputs = (h: ProfileHarness) =>
  h.voice.raw
    .filter((m): m is { type: string; items?: { call_id: string; content: { text: string }[] }[] } =>
      (m as { type?: string }).type === 'conversation.item.create')
    .flatMap((m) => m.items ?? [])
    .map((it) => ({ callId: it.call_id, output: JSON.parse(it.content[0].text) as Record<string, unknown> }));

const openReading = async (h: ProfileHarness, lessonId: string, expectedOpened = 2) => {
  const ws = await h.app.injectWS(`/ws/voice?reading=${lessonId}&q=1`, { headers: { host: 'localhost:8787' } });
  await waitFor(() => h.voice.opened.length >= expectedOpened);
  return ws;
};

const sheetMsg = JSON.stringify({
  type: 'sheet',
  reply: {
    ok: true,
    sheet: {
      worksheetId: 'w-talk', subject: 'math', title: 't', skipped: [],
      items: [{ n: 1, question: '8 + 5 =', student_answer: '12', correct_answer: '13', is_correct: false, check: { kind: 'arith', expr: '8+5' } }],
    },
  },
});

const putTestProfile = (h: ProfileHarness) => h.app.inject({
  method: 'PUT', url: '/api/settings',
  payload: { grade: 'g-test', age: 9, textbook: '北师大版', learnerNote: '喜欢积木', videoDemos: true },
});

const putDefaultProfile = (h: ProfileHarness) => h.app.inject({
  method: 'PUT', url: '/api/settings',
  payload: { grade: 'g1', age: 7, textbook: '人教版', learnerNote: '新的备注', videoDemos: true },
});

const runOpenTalkSheetAndPractice = async (h: ProfileHarness, ws: Awaited<ReturnType<typeof openVoice>>) => {
  h.voice.emit().toolCalls?.([{ callId: 'c-prac', name: 'make_practice', args: { skill: '测试数学技能', subject: 'math' } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 'c-prac'));
  ['Test Grade', '北师大版', '9-year-old', '喜欢积木'].forEach((s) => expect(h.provider.calls[0].prompt).toContain(s));
  expect(h.provider.calls[0].prompt).not.toContain('新的备注');
  ws.send(sheetMsg);
  await waitFor(() => h.provider.calls.some((c) => c.prompt.includes('TEST_EXPLAIN_METHODS_MARKER')));
  const explainIdx = h.provider.calls.findIndex((c) => c.prompt.includes('TEST_EXPLAIN_METHODS_MARKER'));
  expect(h.provider.calls[explainIdx - 1].prompt).toContain('Test Grade');
  expect(h.provider.calls[explainIdx - 1].prompt).not.toContain('Grade 1');
  ['Test Grade', '北师大版', '9-year-old', '喜欢积木', 'TEST_EXPLAIN_METHODS_MARKER', '测试年级'].forEach((s) => expect(h.provider.calls[explainIdx].prompt).toContain(s));
  expect(h.provider.calls[explainIdx].prompt).not.toContain('新的备注');
};

const runOpenTalkMethodAndVideo = async (h: ProfileHarness) => {
  const before = h.provider.calls.length;
  h.voice.emit().toolCalls?.([{ callId: 'c-method', name: 'get_method', args: { question: '9 + 6 = ?', subject: 'math' } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 'c-method'));
  expect(String(toolOutputs(h).find((o) => o.callId === 'c-method')?.output.next)).toContain('测试年级');
  expect(h.provider.calls[before].prompt).toContain('You choose which saved study notes');
  expect(h.provider.calls[before].prompt).toContain('Test Grade');
  expect(h.provider.calls[before].prompt).not.toContain('Grade 1');
  h.voice.emit().toolCalls?.([{ callId: 'c-video', name: 'make_video', args: { topic: '8 + 5 = 13' } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 'c-video'));
  ['九岁', '测试年级'].forEach((s) => expect(h.videoPrompts[0]).toContain(s));
};

const checkTalkWiring = async (h: ProfileHarness) => {
  const talk = await openVoice(h);
  h.voice.emit().toolCalls?.([{ callId: 't-method', name: 'get_method', args: { question: '3 + 4 = ?', subject: 'math' } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 't-method'));
  expect(String(toolOutputs(h).find((o) => o.callId === 't-method')?.output.next)).toContain('测试年级');
  talk.send(sheetMsg);
  await waitFor(() => h.provider.calls.length >= 1);
  expect(h.provider.calls[0].prompt).toContain('没有相关的学习记录：用熟悉的测试年级方法讲');
  h.voice.emit().toolCalls?.([{ callId: 't-video', name: 'make_video', args: { topic: '3 + 4' } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 't-video'));
  ['九岁', '测试年级'].forEach((s) => expect(h.videoPrompts[0]).toContain(s));
  talk.terminate();
};

const checkReadingWiring = async (h: ProfileHarness) => {
  const readRes = (await h.app.inject({ method: 'POST', url: '/api/read', payload: { image: 'AAA', focus: '' } })).json();
  await h.app.inject({ method: 'POST', url: '/api/read/ask', payload: { id: readRes.id, question: '怎么做', n: 1 } });
  expect(h.provider.calls.at(-1)?.prompt).toContain('你是耐心的测试年级老师');
  expect(h.provider.calls.at(-1)?.prompt).toContain('没有相关的学习记录：用熟悉的测试年级方法讲');
  const rws = await openReading(h, readRes.id);
  await putDefaultProfile(h);
  h.voice.emit().toolCalls?.([{ callId: 'r-method', name: 'get_method', args: { n: 1 } }]);
  await waitFor(() => toolOutputs(h).some((o) => o.callId === 'r-method'));
  expect(String(toolOutputs(h).find((o) => o.callId === 'r-method')?.output.next)).toContain('测试年级');
  rws.send(JSON.stringify({ type: 'focus', n: 2 }));
  await waitFor(() => h.voice.updates.length > 0);
  ['9 岁', '测试年级', '北师大版', '喜欢积木'].forEach((s) => expect(h.voice.updates[0]).toContain(s));
  expect(h.voice.updates[0]).not.toContain('新的备注');
  rws.terminate();
};

describe('voice session profile isolation and real-route wiring', () => {
  it('an open talk keeps the profile it started with across practice, sheet explain, note picking, get_method and video', { meta: { guards: ['R364.7'] } }, async () => {
    const h = await setupProfileServer([practiceReply, practiceReply, pickReply, explainReply, pickReply], { gradePacks: [GRADE_1, TEST_PACK] });
    try {
      await putTestProfile(h);
      await seedNote(h);
      const ws = await openVoice(h);
      expect(h.voice.opened[0].instructions).toContain('测试年级');
      await putDefaultProfile(h);
      await runOpenTalkSheetAndPractice(h, ws);
      await runOpenTalkMethodAndVideo(h);
      ws.terminate();
    } finally { await h.app.close(); }
  });

  it('FLOW covers talk/reading get_method, /api/read/ask notes, sheet explainer notes, voice make_video and reading persona update', { meta: { guards: ['R364.9'] } }, async () => {
    const h = await setupProfileServer([explainReply, readTwoReply, askReply], { gradePacks: [GRADE_1, TEST_PACK] });
    try {
      await putTestProfile(h);
      await checkTalkWiring(h);
      await checkReadingWiring(h);
    } finally { await h.app.close(); }
  });

  it('reading voice make_video keeps the session profile after settings change', { meta: { guards: ['R364.33'] } }, async () => {
    const h = await setupProfileServer([readTwoReply], { gradePacks: [GRADE_1, TEST_PACK] });
    try {
      await putTestProfile(h);
      const readRes = (await h.app.inject({ method: 'POST', url: '/api/read', payload: { image: 'AAA', focus: '' } })).json();
      const rws = await openReading(h, readRes.id, 1);
      await putDefaultProfile(h);
      h.voice.emit().toolCalls?.([{ callId: 'r-video', name: 'make_video', args: { topic: '3 + 4' } }]);
      await waitFor(() => toolOutputs(h).some((o) => o.callId === 'r-video'));
      ['九岁', '测试年级'].forEach((s) => expect(h.videoPrompts[0]).toContain(s));
      ['七岁', '一年级'].forEach((s) => expect(h.videoPrompts[0]).not.toContain(s));
      rws.terminate();
    } finally { await h.app.close(); }
  });
});

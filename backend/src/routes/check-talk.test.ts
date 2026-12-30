import { expect, it, onTestFinished, vi } from 'vitest';
import { fakeVoice, FAKE_USAGE } from '../voice/fake-provider';
import { recentUsage } from '../usage/ledger';

import { accepted, grade, plan, world } from './check-talk-fixture';

const assertHidden = (item: object) => {
  expect(Object.keys(item).filter(key => ['correct_answer', 'accepted_answers', 'explain_zh'].includes(key))).toEqual([]);
};

const assertHiddenRecap = (recap: { lines: unknown }) => {
  expect(recap.lines).toEqual([{ language: 'zh', text: '对，答案是 “5”，是你自己算出来的！你是先从哪个数里减的？' }]);
  expect(recap).not.toHaveProperty('answer');
  expect(JSON.stringify(recap)).not.toContain('应该是');
};

it('keeps the key out of the child JSON through the recap and saves the full key for parents', { meta: { guards: ['R371.1'] } }, async () => {
  const w = await world();
  const reading = await w.open();
  assertHidden(reading.items[0]);
  expect(w.provider.calls).toHaveLength(1);
  const marked = await w.mark(reading.checkId);
  assertHidden(marked.items[0]);
  expect(marked.attempts[0]).toMatchObject({ correct: '', student: '6', right: false });
  await w.post('/api/attempts', { checkId: reading.checkId, attempts: marked.attempts });
  expect((await w.app.inject('/api/attempts')).json().rows).toContainEqual(expect.objectContaining({ correct: '5', student: '6' }));
  await expect.poll(async () => (await w.start(reading.checkId)).kind).toBe('turn');
  const { session } = await w.start(reading.checkId);
  const child = (text: string) => w.send(reading.checkId, session, { type: 'child', text });
  expect(await child('不够')).toMatchObject({ step: 1 });
  assertHiddenRecap(await child('5'));
  expect(await child('从 10 里减')).toMatchObject({ ended: true, answer: '5' });
  expect(await child('再说一遍')).toMatchObject({ kind: 'expired', message: expect.any(String) });
});

it('marks again when she corrects a reading after a lost reply, and reuses the marks for the same readings', { meta: { guards: ['R371.36'] } }, async () => {
  const w = await world(['{}']);
  const { checkId } = await w.open();
  const confirm = (edits: object) => w.post('/api/check/confirm', { checkId, edits });
  const lost = await confirm({});
  expect(lost.attempts[0]).toMatchObject({ student: '6', right: false });
  expect(await confirm({})).toEqual(lost);
  const marked = await confirm({ 0: '5' });
  expect(marked.attempts[0]).toMatchObject({ student: '5', right: true });
  await w.post('/api/attempts', { checkId, attempts: marked.attempts });
  expect((await w.app.inject('/api/attempts')).json().rows).toEqual([expect.objectContaining({ student: '5', right: true })]);
});

it('shares planning across duplicate starts and buys the written explanation only on fallback', { meta: { guards: ['R371.2'] } }, async () => {
  const w = await world(['{}', '{}', '{"items":[{"i":0,"explain_zh":"先从十里减，答案是 5。"}]}'], grade.replace('explain_zh', 'ignored'));
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('written');
  const results = await Promise.all([w.start(checkId), w.start(checkId)]);
  expect(results[0]).toEqual(results[1]);
  expect(results[0]).toMatchObject({ answer: '5', explanation: { explain_zh: '先从十里减，答案是 5。' } });
  expect(recentUsage(w.db, 20).map(r => r.purpose).sort()).toEqual(['explain', 'grade', 'teach-plan', 'teach-plan']);
});

it('expires an idle session and allows the same checked item to start again', { meta: { guards: ['R371.3'] } }, async () => {
  const w = await world();
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const first = await w.start(checkId);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30 * 60_000);
  try {
    expect(await w.send(checkId, first.session, { type: 'repeat' })).toMatchObject({ kind: 'expired', message: expect.any(String) });
    expect((await w.start(checkId)).session).not.toBe(first.session);
  } finally { clock.mockRestore(); }
});

it('a tap reveals during a pending speaker turn and suppresses the stale reply', { meta: { guards: ['R371.5'] } }, async () => {
  const w = await world();
  const original = w.provider.complete;
  const speaking = vi.fn();
  w.provider.complete = req => {
    if (!req.prompt.includes('用一句话直接回答她的问题')) return original(req);
    speaking();
    return new Promise(() => {});
  };
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const pending = w.send(checkId, session, { type: 'child', text: '为什么不用 3 减？' });
  await vi.waitFor(() => expect(speaking).toHaveBeenCalled());
  const tap = await w.send(checkId, session, { type: 'reveal_answer', via: 'tap' });
  expect(tap).toMatchObject({ kind: 'turn', answer: '5', ended: true });
  expect(await pending).toMatchObject({ kind: 'expired' });
});

it('typed answer requests get one hint and then reveal the answer', { meta: { guards: ['R371.6'] } }, async () => {
  const w = await world();
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const request = { type: 'child', text: '告诉我答案' };
  const first = await w.send(checkId, session, request);
  expect(first.ended).toBe(false);
  expect(first.answer).toBeUndefined();
  expect(await w.send(checkId, session, request)).toMatchObject({ kind: 'turn', answer: '5', ended: true });
});


const trafficPlan = JSON.stringify({ noteFits: false, noteId: null, steps: [
  { goal: 'Notice the light', clue: 'Look at the light.', question: 'What color is the light?', check: accepted('red', '红色'),
    hint: 'Is the light red or green?', hintCheck: accepted('red', '红色'), together: 'The light is red.', questionZh: '灯是什么颜色？', hintZh: '灯是红色还是绿色？',
    clueZh: '看看这盏灯。', togetherZh: '灯是红色的。' },
  { goal: 'Choose the word', clue: 'Think about the light.', question: 'Do we go or stop?', check: { ...accepted('stop'), wrong: ['go'] },
    hint: 'Which word fits: go or stop?', hintCheck: { ...accepted('stop'), wrong: ['go'] }, together: 'We stop.', questionZh: '选 go 还是 stop？', hintZh: '红灯时，选 go 还是 stop？',
    clueZh: '想想灯的颜色。', togetherZh: '我们选 stop。' },
], closingQuestion: 'Which color helped you choose?' });
const trafficSheet = JSON.stringify({ subject: 'english', title: 'Traffic', items: [
  { question: 'At a red light, we ___. (go / stop)', options: ['go', 'stop'], student_answer: 'go', correct_answer: 'stop',
    is_correct: false, explain_zh: '红灯要停。' },
] });

it('the check route keeps a talk open when stop is a printed answer', { meta: { guards: ['R371.7'] } }, async () => {
  const w = await world([trafficPlan], trafficSheet);
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const child = (text: string) => w.send(checkId, session, { type: 'child', text });
  expect(await child('red')).toMatchObject({ step: 1, ended: false });
  expect(await child('stop')).toMatchObject({ question: 'Which color helped you choose?', ended: false });
  expect(await child('red')).toMatchObject({ answer: 'stop', ended: true });
});

const recognizer = async () => {
  const voice = fakeVoice();
  const w = await world([plan], grade, voice);
  const { checkId } = await w.open();
  await w.mark(checkId);
  await expect.poll(async () => (await w.start(checkId)).kind).toBe('turn');
  const { session } = await w.start(checkId);
  const connect = async (item = 0, id = session) => {
    const frames: unknown[] = [];
    const socket = await w.app.injectWS(`/ws/check-talk?checkId=${checkId}&item=${item}&session=${id}`, {
      headers: { host: 'localhost' },
    }, { onInit: ws => ws.on('message', (data, binary) => frames.push(binary ? data : JSON.parse(data.toString()))) });
    onTestFinished(() => socket.terminate());
    return { socket, frames };
  };
  return { ...w, voice, connect, checkId, session };
};

const emitRecognition = (on: ReturnType<ReturnType<typeof fakeVoice>['emit']>) => {
  on.speechStarted?.();
  on.userText?.('不', false);
  on.transcript?.('不够', 'utterance-1');
  on.transcript?.('不够', 'utterance-1');
  on.transcript?.(' ', 'utterance-2');
  on.asrFailed?.();
  on.botText?.('provider answer', true);
  on.audioStarted?.();
  on.audio?.(Buffer.alloc(640));
  on.usage?.(FAKE_USAGE);
};

it('check recognition forwards only unique completed transcripts and records vendor usage', { meta: { guards: ['R371.8'] } }, async () => {
  const w = await recognizer();
  expect(w.voice.opened).toHaveLength(0);
  expect((await w.connect(1)).frames).toEqual([{ type: 'closed' }]);
  const { frames } = await w.connect();
  await vi.waitFor(() => expect(frames).toEqual([{ type: 'ready' }]));
  expect((await w.connect()).frames).toEqual([{ type: 'closed' }]);
  emitRecognition(w.voice.emit());
  expect(w.voice.raw).toContainEqual({ type: 'response.cancel' });
  await vi.waitFor(() => expect(frames).toEqual([
    { type: 'ready' }, { type: 'speechStarted' }, { type: 'transcript', text: '不够' },
    { type: 'unheard' }, { type: 'unheard' },
  ]));
  expect(recentUsage(w.db, 20)).toContainEqual(expect.objectContaining({ purpose: 'teach-asr', outputAudioTokens: 50 }));
  await w.send(w.checkId, w.session, { type: 'stop' });
  await vi.waitFor(() => expect(w.voice.closed()).toBe(1));
});

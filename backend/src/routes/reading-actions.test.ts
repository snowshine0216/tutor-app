import { expect, it } from 'vitest';
import { buildServer } from '../server';
import { testConfig } from '../test-config';
import { openDb } from '../store/db';
import { fakeVoice } from '../voice/fake-provider';
import { fakeProvider } from '../brain/fake';

const sheet = { subject: 'english', questions: [
  { kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', answer: 'orange', options: [], meaning: '米娅喜欢什么水果？', prompt: '填什么？' },
  { kind: 'choose', sentence: 'Would you like some tea?', answer: 'Yes, please.', options: ['Yes, please.', 'No, thanks.'], meaning: '要喝茶吗？', prompt: '选什么？' },
  { kind: 'fill', sentence: 'Look and complete: sou___', answer: 'p', accepted: ['soup'], options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？' },
] };

const setup = async () => {
  const db = openDb(':memory:');
  const voice = fakeVoice();
  let audioStarts = 0;
  const provider = fakeProvider([JSON.stringify(sheet)]);
  const app = await buildServer({ db, config: testConfig({ TUTOR_FOLLOWUP_ENABLED: '1' }), pickBrain: () => ({ missing: 'X' }),
    brainFor: () => ({ provider, effort: 'off' }), voice: () => ({ ...voice.provider,
      open: (opts, events) => voice.provider.open(opts, { ...events, audioStarted: () => { audioStarts++; events.audioStarted?.(); } }),
    }) });
  const { id } = (await app.inject({ method: 'POST', url: '/api/read', payload: { image: 'synthetic' } })).json();
  const frames: Array<Record<string, unknown>> = [];
  const socket = await app.injectWS(`/ws/voice?reading=${id}&q=1&auto=1`, { headers: { host: 'localhost' } }, {
    onInit: (ws) => ws.on('message', (data, binary) => { if (!binary) frames.push(JSON.parse(data.toString())); }),
  });
  const say = async (text: string) => {
    const before = audioStarts;
    voice.emit().userText?.(text, true);
    await expect.poll(() => audioStarts).toBe(before + 1);
    await expect.poll(() => frames.filter((m) => m.type === 'audioDone').length).toBe(audioStarts);
    return String(frames.filter((m) => m.type === 'botText').at(-1)?.text);
  };
  const rows = () => db.prepare('SELECT a.*, COALESCE(s.fail_count, 1) AS fail_count FROM attempts a LEFT JOIN attempt_stats s ON a.id=s.id ORDER BY a.id').all();
  const moves = () => frames.filter((m) => m.type === 'show' && m.view === 'nextQuestion').map((m) => m.n);
  return { app, db, voice, socket, say, rows, moves, frames, close: async () => { socket.terminate(); await app.close(); db.close(); } };
};

it.each(['Yes, please.', 'Yes, next one.'])('F3 route: %s advances and reads once, with unchanged attempt rows and repeat counts', { meta: { guards: ['R137.3'], cases: [
  'F3 route: Yes, please. advances and reads once, with unchanged attempt rows and repeat counts',
  'F3 route: Yes, next one. advances and reads once, with unchanged attempt rows and repeat counts',
] } }, async (confirmation) => {
  const s = await setup();
  try {
    expect(await s.say('Orange')).toContain('Great job');
    const before = s.rows();
    expect(await s.say(confirmation)).toContain('Question two.');
    expect(s.moves()).toEqual([2]);
    expect(s.rows()).toEqual(before);
    // The identical phrase is an answer when the new question asks for it.
    expect(await s.say('Yes, please.')).toContain('Great job');
    expect(s.moves()).toEqual([2]);
    expect(s.rows()).toEqual(before);
  } finally { await s.close(); }
});

it('F3 route: reread leaves a confirmed miss and its repeat count unchanged, without exposing the key', { meta: { guards: ['R137.4'] } }, async () => {
  const s = await setup();
  try {
    await s.say('skip');
    await s.say('skip');
    expect(await s.say('bee')).toContain('The blank is the letter "B". Right?');
    expect(s.rows()).toEqual([]);
    expect(await s.say('Yes')).toContain('Not quite');
    expect(s.rows()).toEqual([expect.objectContaining({ student: 'b', is_right: 0, fail_count: 1 })]);
    const before = s.rows();
    expect(await s.say('Repeat please')).toBe('Question three. Look and complete: soublank');
    expect(s.moves()).toEqual([2, 3]);
    expect(s.rows()).toEqual(before);
  } finally { await s.close(); }
});

it.each(['Yes.', 'No.'])('F4 route: help replaces praise before %s, stays at Q1 and saves help once', { meta: { guards: ['R137.5'], cases: [
  'F4 route: help replaces praise before Yes., stays at Q1 and saves help once',
  'F4 route: help replaces praise before No., stays at Q1 and saves help once',
] } }, async (answer) => {
  const s = await setup();
  try {
    await s.say('Orange');
    expect(await s.say('before 是什么意思')).toContain('之前');
    expect(s.rows()).toEqual([expect.objectContaining({ student: 'orange', is_right: 1, fail_count: 1 })]);
    const before = s.rows();
    await s.say(answer);
    expect(s.moves()).toEqual([]);
    expect(s.rows()).toEqual(before);
    await s.say('before 是什么意思');
    expect(s.rows()).toEqual(before);
    // A late provider response/tool from the old invitation cannot move the screen.
    s.voice.emit().toolCalls?.([{ callId: 'stale-next', name: 'next_question', args: {} }]);
    await s.say('Yes, please.');
    expect(s.moves()).toEqual([]);
    expect(s.rows()).toEqual(before);
    expect(await s.say('Orange')).toContain('Great job');
    const afterRetry = s.rows();
    expect(afterRetry).toEqual([expect.objectContaining({ student: 'orange', is_right: 1, err: 'help', fail_count: 1 })]);
    expect(await s.say('Yes, next one.')).toContain('Question two.');
    expect(s.moves()).toEqual([2]);
    expect(s.rows()).toEqual(afterRetry);
  } finally { await s.close(); }
});

it('G4 delivers a resolution after help and a correct answer, without another wrong receipt', { meta: { guards: ['R150.1'] } }, async () => {
  const s = await setup();
  try {
    await s.say('before 是什么意思');
    await s.say('Orange');
    expect(s.frames.filter(m => m.type === 'mistakeSaved').map(m => m.status)).toEqual(['help', 'resolved']);
    expect(s.rows()).toEqual([expect.objectContaining({ student: 'orange', is_right: 1, err: 'help' })]);
  } finally { await s.close(); }
});

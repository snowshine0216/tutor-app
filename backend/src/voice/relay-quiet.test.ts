// T128: after 老师停一下 during a note lookup, the reply that the late result starts is never heard.
import { describe, expect, it } from 'vitest';
import type { ChosenNotes } from '../memory/notes';
import { fakeVoice } from './fake-provider';
import { startRelay } from './relay';
import { beVerb, defer, mathNote, parseRaw, waitFor } from './relay-turn-fixtures';
import { readingKit } from './tools/reading';
import type { KeyedLesson } from '../brain/reading';

const lesson: KeyedLesson = {
  id: 'l', subject: 'math', points: [],
  questions: [1, 2].map((n) => ({ n, label: `${n}`, kind: 'other', sentence: '8 + 5 = ___', meaning: '算一算', prompt: '等于几？', keywords: [], options: [], answer: '13', check: { kind: 'arith', expr: '8+5' } })),
};

/** A 拍照读题 chat whose get_method lookup is still running. */
const open = async () => {
  const f = fakeVoice({ silent: true });
  const gate = defer<ChosenNotes>();
  const sent: { type?: string; text?: string }[] = []; const heard: number[] = [];
  const kit = readingKit(lesson, { judgeAnswers: true, focus: () => 1, notes: () => gate.promise });
  const relay = await startRelay({
    socket: { sendJson: (m) => sent.push(m), sendBinary: (b) => heard.push(b[0]), close: () => undefined },
    provider: f.provider, settings: { tutorName: '喵老师', childName: '小雨', voice: 'v', speed: 0 }, record: () => undefined, now: () => new Date(0), initialFocus: 1, kit,
  });
  const page = (m: object) => relay.onText(JSON.stringify(m));
  /** The model speaks: one reply with its audio marked by n. */
  const reply = (n: number) => { const on = f.emit(); on.audioStarted?.(); on.audio?.(Buffer.alloc(4, n)); on.botText?.(`reply ${n}`, true); on.audioDone?.(); };
  f.emit().userText?.('这题讲个故事吧', true);
  f.emit().toolCalls?.([{ callId: 'm1', name: 'get_method', args: { n: 1 } }]);
  const deliver = async () => { gate.resolve({ via: 'pick', notes: [mathNote, beVerb] }); await waitFor(() => parseRaw(f.raw).length > 0); };
  return { f, relay, page, reply, deliver, heard, captions: () => sent.filter((m) => m.type === 'botText').map((m) => m.text) };
};

const release: [string, (h: Awaited<ReturnType<typeof open>>) => void][] = [
  ['she speaks', (h) => h.f.emit().userText?.('为什么讲故事', true)],
  ['she starts to speak', (h) => h.f.emit().speechStarted?.()],
  ['the page reads a line', (h) => h.page({ type: 'say', text: '准备好了吗？' })],
  ['the question changes', (h) => h.page({ type: 'focus', n: 2 })],
];

describe('relay after 老师停一下', () => {
  it('VOICE: the reply to a result that comes after a stop is cancelled, not heard and not shown', { meta: { guards: ['R332.5'] } }, async () => {
    const h = await open();
    h.page({ type: 'interrupt' });
    await h.deliver();
    const cancels = () => h.f.raw.filter((m) => (m as { type?: string }).type === 'response.cancel').length;
    const before = cancels();
    h.reply(1);
    h.page({ type: 'interrupt' });
    h.reply(2);
    expect([h.heard, h.captions(), cancels() > before]).toEqual([[], [], true]);
    await h.relay.onClose();
  });

  it.each(release)('VOICE: after a stop the tutor is heard again when %s', { meta: { guards: ['R332.6'], cases: [
    'relay after 老师停一下 VOICE: after a stop the tutor is heard again when she speaks',
    'relay after 老师停一下 VOICE: after a stop the tutor is heard again when she starts to speak',
    'relay after 老师停一下 VOICE: after a stop the tutor is heard again when the page reads a line',
    'relay after 老师停一下 VOICE: after a stop the tutor is heard again when the question changes',
  ] } }, async (_, act) => {
    const h = await open();
    h.page({ type: 'interrupt' });
    await h.deliver();
    act(h);
    h.reply(3);
    expect(h.heard).toEqual([3]);
    await h.relay.onClose();
  });

  it('VOICE: without a stop, or with a stop after the result, replies are heard as before', { meta: { guards: ['R332.7'] } }, async () => {
    const h = await open();
    await h.deliver();
    h.reply(4);
    h.page({ type: 'interrupt' });
    h.f.emit().userText?.('接着讲故事', true);
    h.reply(5);
    expect(h.heard).toEqual([4, 5]);
    await h.relay.onClose();
  });
});

it('VOICE: when she already speaks again before the late result comes, the reply to her is heard', { meta: { guards: ['R332.10'] } }, async () => {
  const early = [(h: Awaited<ReturnType<typeof open>>) => h.f.emit().speechStarted?.(), (h: Awaited<ReturnType<typeof open>>) => h.f.emit().userText?.('那', false)];
  for (const act of early) {
    const h = await open();
    h.page({ type: 'interrupt' });
    act(h);
    await h.deliver();
    h.reply(6);
    expect(h.heard).toEqual([6]);
    await h.relay.onClose();
  }
});

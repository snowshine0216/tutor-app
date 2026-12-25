// T128 (READ, VOICE, SAFE): persona N7 rule, relay tool declaration and sendRaw delivery.
import { describe, expect, it } from 'vitest';
import type { Entry } from '@tutor/shared';
import type { KeyedLesson } from '../brain/reading';
import { summarize } from '../memory/summary';
import { fakeVoice } from './fake-provider';
import { personaFor, type PersonaInput } from './persona';
import { startRelay } from './relay';
import { readingKit } from './tools/reading';

const note: Entry = { id: 1, subject: 'math', topic: '凑十法', state: 'learned', note: '先凑成十再相加', pitfalls: '', learnedOn: '2026-12-01', updated: 1 };
const lesson: KeyedLesson = {
  id: 'l1', subject: 'math', points: [],
  questions: [{ n: 1, label: '1', kind: 'other', sentence: '8 + 5 = ___', meaning: '算一算', prompt: '等于几？', keywords: [], options: [], answer: '13', check: { kind: 'arith', expr: '8+5' } }],
};
const baseSettings = { tutorName: '喵老师', childName: '小雨', voice: 'v', speed: 0 };
const waitFor = async (ok: () => boolean) => { for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 5)); };
const socketSpy = () => {
  const sent: object[] = [];
  return { sent, socket: { sendJson: (m: object) => sent.push(m), sendBinary: () => undefined, close: () => undefined } };
};
const talkDeps = (notes: (it: { question: string }) => Promise<{ via: 'pick'; notes: Entry[] }>) => ({
  practice: async () => ({ setId: 'p', subject: 'math' as const, skill: '加法', tip: null, model: 'm', items: [] }),
  learner: () => summarize([], new Date()),
  save: () => undefined,
  notes,
});

describe('persona and relay get_method integration', () => {
  it('READ: personaFor omits knowledge and adds the N7 get_method rule on both pages', { meta: { guards: ['R330.37'] } }, () => {
    const check: PersonaInput = { tutorName: '喵老师', childName: '小雨' };
    expect('knowledge' in check).toBe(false);
    const talk = personaFor({ tutorName: '喵老师', childName: '小雨' });
    const reading = personaFor({ tutorName: '喵老师', childName: '小雨', reading: '{"lesson":{}}' });
    for (const text of [talk, reading]) {
      expect(text).toMatch(/get_method/);
      expect(text).toMatch(/只读题.*不要调用/);
    }
    expect(talk).not.toContain('先参考学习记录');
    expect(reading).not.toContain('先参考学习记录');
  });

  it('VOICE: relay declares get_method on reading page and sends its output to sendRaw', { meta: { guards: ['R330.38'] } }, async () => {
    const f = fakeVoice();
    const { socket } = socketSpy();
    const kit = readingKit(lesson, { focus: () => 1, notes: async () => ({ via: 'pick', notes: [note] }) });
    const relay = await startRelay({ socket, provider: f.provider, settings: baseSettings, record: () => undefined, now: () => new Date(), initialFocus: 1, kit });
    expect(f.opened[0].tools?.map((t) => t.name)).toContain('get_method');
    f.emit().toolCalls?.([{ callId: 'c1', name: 'get_method', args: {} }]);
    await waitFor(() => f.raw.length > 0);
    expect(JSON.stringify(f.raw)).toContain('凑十法');
    expect(JSON.stringify(f.raw)).toContain('先凑成十再相加');
    await relay.onClose();
  });

  it('VOICE: relay declares get_method on talk page and sends its output to sendRaw', { meta: { guards: ['R330.39'] } }, async () => {
    const f = fakeVoice();
    const { socket } = socketSpy();
    const tools = talkDeps(async () => ({ via: 'pick', notes: [note] }));
    const relay = await startRelay({ socket, provider: f.provider, settings: baseSettings, record: () => undefined, now: () => new Date(), tools });
    expect(f.opened[0].tools?.map((t) => t.name)).toContain('get_method');
    f.emit().toolCalls?.([{ callId: 'c2', name: 'get_method', args: { question: '8 + 5 = ?' } }]);
    await waitFor(() => f.raw.length > 0);
    expect(JSON.stringify(f.raw)).toContain('凑十法');
    await relay.onClose();
  });

  it('READ: relay newPhoto in talk carries no notes and makes no pick call', { meta: { guards: ['R330.40'] } }, async () => {
    const f = fakeVoice();
    const { socket } = socketSpy();
    let picks = 0;
    const tools = talkDeps(async () => { picks += 1; return { via: 'pick', notes: [note] }; });
    const relay = await startRelay({ socket, provider: f.provider, settings: baseSettings, record: () => undefined, now: () => new Date(), tools });
    const sheet = { ok: true, sheet: { worksheetId: 'w1', subject: 'math', title: '口算', items: [{ question: '8+5=', student_answer: '12', correct_answer: '13', is_correct: false }] } };
    relay.onText(JSON.stringify({ type: 'sheet', reply: sheet }));
    await waitFor(() => f.opened.length >= 2);
    expect(f.opened[1].instructions).not.toContain(note.note);
    expect(picks).toBe(0);
    await relay.onClose();
  });

  it('SAFE: closing relay during a slow get_method pick does not throw or send on closed session', { meta: { guards: ['R330.41'] } }, async () => {
    const f = fakeVoice();
    const { socket } = socketSpy();
    let resolve: (v: { via: 'pick'; notes: Entry[] }) => void = () => {};
    const pending = new Promise<{ via: 'pick'; notes: Entry[] }>((r) => { resolve = r; });
    const tools = talkDeps(() => pending);
    const relay = await startRelay({ socket, provider: f.provider, settings: baseSettings, record: () => undefined, now: () => new Date(), tools });
    f.emit().toolCalls?.([{ callId: 'slow', name: 'get_method', args: { question: '8 + 5 = ?' } }]);
    await relay.onClose();
    resolve({ via: 'pick', notes: [note] });
    await new Promise((r) => setTimeout(r, 10));
    expect(f.raw).toEqual([]);
  });
});

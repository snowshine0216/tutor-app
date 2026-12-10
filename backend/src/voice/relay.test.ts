import { describe, it, expect } from 'vitest';
import { parseClientMessage, startRelay } from './relay';
import { fakeVoice, FAKE_USAGE } from './fake-provider';
import type { UsageRow } from '../usage/ledger';
import { summarize } from '../memory/summary';
import type { AttemptInput } from '@tutor/shared';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('parseClientMessage (browser → relay control messages)', () => {
  it('accepts the known commands and rejects anything else', () => {
    expect(parseClientMessage('{"type":"mute"}')).toEqual({ type: 'mute' });
    expect(parseClientMessage('{"type":"say","text":"你好"}')).toEqual({ type: 'say', text: '你好' });
    expect(parseClientMessage('{"type":"say","text":""}')).toBeNull();
    expect(parseClientMessage('{"type":"rm -rf"}')).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"type":"toolResult","callId":"c1","result":{"ok":false,"reason":"cancelled"}}'))
      .toEqual({ type: 'toolResult', callId: 'c1', result: { ok: false, reason: 'cancelled' } });
  });
});

const browser = () => {
  const json: Array<Record<string, unknown>> = []; const bin: Buffer[] = []; let closed = false;
  return { json, bin, closed: () => closed, socket: { sendJson: (m: object) => json.push(m as Record<string, unknown>), sendBinary: (b: Buffer) => bin.push(b), close: () => { closed = true; } } };
};
const settings = { tutorName: '喵老师', childName: '小雨', voice: 'v1', speed: -10 };

describe('startRelay (browser ↔ voice session)', () => {
  it('opens with persona, voice and speed, then tells the browser it is ready', async () => {
    const f = fakeVoice(); const b = browser();
    await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(5) });
    expect(f.opened[0]).toMatchObject({ voice: 'v1', speed: -10, instructions: expect.stringContaining('你是喵老师') });
    expect(b.json[0]).toEqual({ type: 'ready', sessionId: 'fake-session' });
  });
  it('forwards mic audio and control messages, audio and captions back, and records usage per response', async () => {
    const f = fakeVoice(); const b = browser(); const rows: UsageRow[] = [];
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: (x) => rows.push(x), now: () => new Date(5) });
    r.onBinary(Buffer.alloc(640, 3));
    r.onText('{"type":"mute"}'); r.onText('{"type":"unmute"}'); r.onText('{"type":"interrupt"}');
    r.onText('{"type":"say","text":"你好"}');
    await sleep(10);
    expect(f.audio).toHaveLength(1);
    expect(f.muted()).toEqual([true, false]);
    expect(f.raw).toContainEqual({ type: 'response.cancel' });
    expect(Buffer.concat(b.bin).length).toBe(960);
    expect(b.json).toContainEqual({ type: 'botText', text: '你好', done: true });
    expect(b.json).toContainEqual({ type: 'audioDone' });
    expect(rows).toEqual([expect.objectContaining({ kind: 'voice', purpose: 'voice', ref: 'fake-session', ts: 5 })]);
    expect(rows[0].outputAudioTokens).toBe(FAKE_USAGE.outputAudio);
  });
  it('the child talking is passed on as speechStarted (the page stops playback)', async () => {
    const f = fakeVoice(); const b = browser();
    await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date() });
    f.emit().speechStarted?.(); f.emit().userText?.('喵老师', false);
    expect(b.json.slice(1)).toEqual([{ type: 'speechStarted' }, { type: 'userText', text: '喵老师', final: false }]);
  });
  it('browser close ends the voice session; a voice error reaches the browser', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date() });
    f.emit().error?.('voice connection lost');
    expect(b.json).toContainEqual({ type: 'error', message: 'voice connection lost' });
    await r.onClose();
    expect(f.closed()).toBe(1);
  });
  it('a failed open is reported and the browser socket closed', async () => {
    const b = browser();
    await startRelay({ socket: b.socket, provider: fakeVoice({ fail: 'InvalidSpeaker' }).provider, settings, record: () => undefined, now: () => new Date() });
    expect(b.json).toEqual([{ type: 'error', message: 'InvalidSpeaker' }]);
    expect(b.closed()).toBe(true);
  });
});

describe('relay voice tools', () => {
  const sheet = { worksheetId: 'w1', subject: 'math', title: '口算', skipped: [],
    items: [{ question: '8+5=', student_answer: '13', read_confidence: 0.9, correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } }] };
  const toolDeps = (saved: AttemptInput[][]) => ({
    practice: async () => { throw new Error('unused'); }, learner: () => summarize([], new Date()), save: (l: AttemptInput[]) => { saved.push(l); },
  });

  it('declares the tools, asks the page for the photo, and answers the model with one combined tool result', async () => {
    const f = fakeVoice(); const b = browser(); const saved: AttemptInput[][] = [];
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: toolDeps(saved) });
    expect(f.opened[0].tools?.map((t) => t.name)).toContain('check_homework');
    f.emit().toolCalls?.([{ callId: 'k1', name: 'check_homework', args: {} }, { callId: 'k2', name: 'get_learner_summary', args: {} }]);
    await sleep(5);
    expect(b.json).toContainEqual({ type: 'tool', name: 'check_homework', callId: 'k1' });
    expect(f.raw).toEqual([]); // still waiting for the photo
    r.onText(JSON.stringify({ type: 'toolResult', callId: 'k1', result: { ok: true, sheet } }));
    await sleep(5);
    expect(f.raw).toHaveLength(1);
    expect(f.raw[0]).toMatchObject({ type: 'conversation.item.create', items: [{ call_id: 'k1', role: 'tool' }, { call_id: 'k2', role: 'tool' }] });
    expect(b.json).toContainEqual({ type: 'toolDone', names: ['check_homework', 'get_learner_summary'], callIds: ['k1', 'k2'] });
    await r.onClose();
    expect(saved).toEqual([[expect.objectContaining({ question: '8+5=', right: true, worksheetId: 'w1' })]]);
  });
  it('closing while the page is taking the photo still answers the model and closes cleanly', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: toolDeps([]) });
    f.emit().toolCalls?.([{ callId: 'k1', name: 'check_homework', args: {} }]);
    await r.onClose();
    await sleep(5);
    expect(f.closed()).toBe(1);
  });
  it('a newer check_homework supersedes the one still waiting for a photo: the old call is answered at once', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: toolDeps([]) });
    f.emit().toolCalls?.([{ callId: 'a', name: 'check_homework', args: {} }]);
    await sleep(5);
    f.emit().toolCalls?.([{ callId: 'b', name: 'check_homework', args: {} }]);
    await sleep(5);
    expect(f.raw).toHaveLength(1);
    expect(f.raw[0]).toMatchObject({ items: [{ call_id: 'a' }] });
    expect(b.json).toContainEqual({ type: 'toolDone', names: ['check_homework'], callIds: ['a'] });
    r.onText(JSON.stringify({ type: 'toolResult', callId: 'b', result: { ok: true, sheet } }));
    await sleep(5);
    expect(f.raw[1]).toMatchObject({ items: [{ call_id: 'b' }] });
  });
  it('two check_homework calls in one batch do not hold the reply for the photo timeout', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: toolDeps([]) });
    f.emit().toolCalls?.([{ callId: 'a', name: 'check_homework', args: {} }, { callId: 'b', name: 'check_homework', args: {} }]);
    await sleep(5);
    r.onText(JSON.stringify({ type: 'toolResult', callId: 'b', result: { ok: true, sheet } }));
    await sleep(5);
    expect(f.raw).toHaveLength(1);
    expect(f.raw[0]).toMatchObject({ items: [{ call_id: 'a' }, { call_id: 'b' }] });
  });
  it('tool calls that arrive after the page left are not run (no paid practice call, no new photo wait)', async () => {
    const f = fakeVoice(); const b = browser(); let made = 0;
    const deps = { ...toolDeps([]), practice: async () => { made += 1; throw new Error('x'); } };
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps });
    await r.onClose();
    f.emit().toolCalls?.([{ callId: 'p', name: 'make_practice', args: { skill: '加法' } }]);
    await sleep(5);
    expect(made).toBe(0);
    expect(b.json.filter((m) => m.type === 'tool')).toEqual([]);
  });
  it('a photo that never comes times out into an error result', async () => {
    const f = fakeVoice(); const b = browser();
    await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: toolDeps([]), toolTimeoutMs: 10 });
    f.emit().toolCalls?.([{ callId: 'k1', name: 'check_homework', args: {} }]);
    await sleep(30);
    expect(JSON.parse((f.raw[0] as { items: Array<{ content: Array<{ text: string }> }> }).items[0].content[0].text)).toMatchObject({ error: expect.stringContaining('没有收到照片') });
  });
});

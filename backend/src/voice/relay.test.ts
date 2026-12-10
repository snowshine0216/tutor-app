import { describe, it, expect } from 'vitest';
import { parseClientMessage, startRelay } from './relay';
import { fakeVoice, FAKE_USAGE } from './fake-provider';
import type { UsageRow } from '../usage/ledger';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('parseClientMessage (browser → relay control messages)', () => {
  it('accepts the known commands and rejects anything else', () => {
    expect(parseClientMessage('{"type":"mute"}')).toEqual({ type: 'mute' });
    expect(parseClientMessage('{"type":"say","text":"你好"}')).toEqual({ type: 'say', text: '你好' });
    expect(parseClientMessage('{"type":"say","text":""}')).toBeNull();
    expect(parseClientMessage('{"type":"rm -rf"}')).toBeNull();
    expect(parseClientMessage('not json')).toBeNull();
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

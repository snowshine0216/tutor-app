import { describe, it, expect, afterEach } from 'vitest';
import { seeduplexProvider } from './provider';
import { startFakeSeeduplex, defaultScript, audioDelta, USAGE, type FakeScript } from './fake-server';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const opts = { instructions: '你是喵老师', voice: 'zh_female_vv_uranus_bigtts', speed: -10 };
let stops: Array<() => Promise<void>> = [];
afterEach(async () => { await Promise.all(stops.map((s) => s())); stops = []; });
const fake = async (script?: FakeScript, o?: { acceptDelayMs?: number }) => { const f = await startFakeSeeduplex(script, o); stops.push(f.stop); return f; };

describe('seeduplexProvider', () => {
  it('opens a session with persona, voice and speed; sends the key only as a header', async () => {
    const f = await fake();
    const s = await seeduplexProvider({ apiKey: 'secret-key', url: f.url }).open(opts, {});
    expect(f.received[0]).toMatchObject({ type: 'session.create', session: { instructions: '你是喵老师', audio: { output: { voice: 'zh_female_vv_uranus_bigtts', speed: -10 } } } });
    expect(f.headers[0]['x-api-key']).toBe('secret-key');
    expect(JSON.stringify(f.received)).not.toContain('secret-key');
    expect(s.sessionId()).toBe('sess-1');
    await s.close();
  });
  it('mic audio is re-paced into 20 ms appends; muting sends the mute event and stops the stream', async () => {
    const f = await fake();
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open(opts, {});
    s.sendAudio(Buffer.alloc(640 * 3, 1));
    await sleep(120);
    const appends = f.received.filter((e) => e.type === 'input_audio_buffer.append');
    expect(appends.length).toBeGreaterThanOrEqual(3);
    expect(Buffer.from(String(appends[0].audio), 'base64').length).toBe(640);
    s.setMuted(true);
    await sleep(10);
    const n = f.types().filter((t) => t === 'input_audio_buffer.append').length;
    await sleep(80);
    expect(f.types()).toContain('input_audio_mute.commit');
    expect(f.types().filter((t) => t === 'input_audio_buffer.append').length).toBe(n);
    await s.close();
  });
  it('emits audio, text and usage; close waits for session.closed', async () => {
    const f = await fake();
    const markers: number[] = [];
    const audio: Buffer[] = []; const usage: unknown[] = []; const texts: string[] = [];
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, {
      audioStarted: () => markers.push(audio.length),
      audio: (b) => audio.push(b), usage: (u) => usage.push(u), botText: (t, done) => { if (done) texts.push(t); },
    });
    s.say('你好呀');
    await sleep(60);
    expect(markers).toEqual([0]);
    expect(Buffer.concat(audio).length).toBe(960);
    expect(texts).toEqual(['你好呀']);
    expect(usage).toEqual([{ inputText: 100, inputAudio: 20, cachedText: 0, cachedAudio: 0, outputText: 10, outputAudio: 50 }]);
    await s.close();
    expect(f.types().at(-1)).toBe('session.close');
  });
  it('closing right after a reply keeps the audio stream alive until the late response.done, so the last turn is billed', { meta: { guards: ['R15.1'] } }, async () => {
    // Seeduplex closes a turn (response.done with usage) only while input audio keeps flowing (measured 4–5 s later).
    let appendsAfterReply = -1;
    const script: FakeScript = (ev, reply, socket, conn) => {
      if (ev.type === 'speech_text_buffer.commit') {
        reply({ type: 'response.output_audio.started' }); reply(audioDelta(480)); reply({ type: 'response.output_audio.done' });
        appendsAfterReply = 0;
        return;
      }
      if (ev.type === 'input_audio_buffer.append' && appendsAfterReply >= 0 && ++appendsAfterReply === 5) reply(USAGE);
      defaultScript(ev, reply, socket, conn);
    };
    const f = await fake(script);
    const usage: unknown[] = [];
    let audioDone = false;
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open(opts, { usage: (u) => usage.push(u), audioDone: () => { audioDone = true; } });
    s.say('hi');
    while (!audioDone) await sleep(5);
    await s.close();
    expect(usage).toHaveLength(1);
    expect(f.types().at(-1)).toBe('session.close');
  });
  it('interrupt sends response.cancel', async () => {
    const f = await fake();
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, {});
    s.interrupt();
    await sleep(20);
    expect(f.types()).toContain('response.cancel');
    await s.close();
  });
  it('a 5xx error reconnects and resumes the same session id', async () => {
    const script: FakeScript = (ev, reply, socket, conn) => {
      if (ev.type === 'session.create' && conn === 0) {
        reply({ type: 'session.created', session: { id: 'sess-1' } });
        setTimeout(() => { reply({ type: 'error', error: { code: '55000001', message: 'ServerError' } }); socket.close(); }, 10);
        return;
      }
      defaultScript(ev, reply, socket, conn);
    };
    const f = await fake(script);
    const errors: string[] = [];
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { error: (m) => errors.push(m) });
    await sleep(150);
    expect(f.connections()).toBe(2);
    expect(f.received.filter((e) => e.type === 'session.create')[1]).toMatchObject({ session: { id: 'sess-1' } });
    expect(errors).toEqual([]);
    await s.close();
  });
  it('a 4xx error is reported and not retried', async () => {
    const script: FakeScript = (ev, reply) => {
      if (ev.type === 'session.create') reply({ type: 'error', error: { code: '45000001', message: 'InvalidSpeaker' } });
    };
    const f = await fake(script);
    await expect(seeduplexProvider({ apiKey: 'k', url: f.url }).open(opts, {})).rejects.toThrow(/InvalidSpeaker/);
    expect(f.connections()).toBe(1);
  });
  it('a handshake slower than the open timeout never becomes an orphaned paid session', async () => {
    const f = await fake(defaultScript, { acceptDelayMs: 120 });
    await expect(seeduplexProvider({ apiKey: 'k', url: f.url, openTimeoutMs: 30 }).open(opts, {})).rejects.toThrow(/in time/);
    await sleep(300);
    expect(f.types()).not.toContain('session.create');
  });
  it('a 4xx error after the session opened is reported once and ends it: a later drop does not reconnect', async () => {
    const script: FakeScript = (ev, reply, socket) => {
      if (ev.type !== 'session.create') return;
      reply({ type: 'session.created', session: { id: 'sess-1' } });
      setTimeout(() => reply({ type: 'error', error: { code: '45000002', message: 'BadRequest' } }), 10);
      setTimeout(() => socket.close(), 40);
    };
    const f = await fake(script);
    const errors: string[] = [];
    await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { error: (m) => errors.push(m) });
    await sleep(200);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/BadRequest/);
    expect(f.connections()).toBe(1);
  });
  it('a second 5xx while reconnecting is retried, not swallowed', async () => {
    const script: FakeScript = (ev, reply, socket, conn) => {
      if (ev.type === 'session.create' && conn === 0) {
        reply({ type: 'session.created', session: { id: 'sess-1' } });
        setTimeout(() => { reply({ type: 'error', error: { code: '55000001', message: 'ServerError' } }); socket.close(); }, 10);
        return;
      }
      if (ev.type === 'session.create' && conn === 1) return reply({ type: 'error', error: { code: '55000001', message: 'ServerError' } });
      defaultScript(ev, reply, socket, conn);
    };
    const f = await fake(script);
    const errors: string[] = [];
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { error: (m) => errors.push(m) });
    await sleep(250);
    expect(f.connections()).toBe(3);
    expect(errors).toEqual([]);
    await s.close();
  });
  it('the reconnect budget refills once a session is back, so a long lesson survives several brief drops', async () => {
    const script: FakeScript = (ev, reply, socket, conn) => {
      if (ev.type === 'session.create' && conn < 4) {
        reply({ type: 'session.created', session: { id: 'sess-1' } });
        setTimeout(() => { reply({ type: 'error', error: { code: '55000001', message: 'ServerError' } }); socket.close(); }, 15);
        return;
      }
      defaultScript(ev, reply, socket, conn);
    };
    const f = await fake(script);
    const errors: string[] = [];
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { error: (m) => errors.push(m) });
    await sleep(400);
    expect(f.connections()).toBe(5);
    expect(errors).toEqual([]);
    await s.close();
  });
});

describe('R71 (I2): the voice session is logged by ids and codes, never by content', () => {
  type Line = { event: string; fields: Record<string, unknown> };
  const logger = () => { const lines: Line[] = []; return { lines, log: (event: string, fields: Record<string, unknown> = {}) => lines.push({ event, fields }) }; };
  it('logs the connection with its Doubao log id, a 5xx with its code, and the reconnect', { meta: { guards: ['R71.2'] } }, async () => {
    const script: FakeScript = (ev, reply, socket, conn) => {
      if (ev.type === 'session.create' && conn === 0) {
        reply({ type: 'session.created', session: { id: 'sess-1' } });
        setTimeout(() => { reply({ type: 'error', error: { code: '55000001', message: 'ServerError' } }); socket.close(); }, 10);
        return;
      }
      defaultScript(ev, reply, socket, conn);
    };
    const f = await fake(script);
    const l = logger();
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { log: l.log });
    await sleep(150);
    expect(l.lines.map((x) => x.event)).toEqual(['voice connected', 'voice server error', 'voice reconnect', 'voice connected']);
    expect(l.lines[0].fields).toEqual({ logid: 'fake-logid', reconnect: 0 });
    expect(l.lines[1].fields).toEqual({ code: '55000001' });
    expect(l.lines[2].fields).toEqual({ attempt: 1 });
    await s.close();
  });
  it('logs a fatal error once, with its message', { meta: { guards: ['R71.1'] } }, async () => {
    const script: FakeScript = (ev, reply) => {
      if (ev.type !== 'session.create') return;
      reply({ type: 'session.created', session: { id: 'sess-1' } });
      setTimeout(() => reply({ type: 'error', error: { code: '45000002', message: 'BadRequest' } }), 10);
    };
    const f = await fake(script);
    const l = logger();
    await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { log: l.log });
    await sleep(100);
    const failed = l.lines.filter((x) => x.event === 'voice failed');
    expect(failed).toHaveLength(1);
    expect(String(failed[0].fields.message)).toMatch(/BadRequest/);
  });
  it('logs the upstream close code when Doubao drops the line', { meta: { guards: ['R71.3'] } }, async () => {
    const script: FakeScript = (ev, reply, socket, conn) => {
      defaultScript(ev, reply, socket, conn);
      if (ev.type === 'session.create' && conn === 0) setTimeout(() => socket.close(4001), 10);
    };
    const f = await fake(script);
    const l = logger();
    const s = await seeduplexProvider({ apiKey: 'k', url: f.url }).open({ ...opts, muted: true }, { log: l.log });
    await sleep(150);
    expect(l.lines).toContainEqual({ event: 'voice upstream closed', fields: { code: 4001 } });
    await s.close();
  });
});

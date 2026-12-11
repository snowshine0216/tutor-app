// T4 spike: one real Seeduplex session from the terminal.
// Usage: npm run voice:spike -- [q1.wav] [q2.wav]   (16 kHz mono int16; defaults in backend/data/spike/)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig, requireKey } from '../src/config';
import { connectSeeduplex } from '../src/voice/seeduplex/client';
import { sessionCreate, audioAppend, toolResult, PACKET_BYTES, OUTPUT_RATE, type ServerEvent } from '../src/voice/seeduplex/events';
import { pcmFromWav, wavFromPcm, chunkPcm } from '../src/voice/wav';
import { requireSpend } from '../src/safety';

const dataDir = fileURLToPath(new URL('../data/spike/', import.meta.url));
const fixtureDir = fileURLToPath(new URL('../src/voice/seeduplex/__fixtures__/', import.meta.url));
const [q1 = `${dataDir}q1.wav`, q2 = `${dataDir}q2.wav`] = process.argv.slice(2);

const loadPcm = (path: string) => {
  const w = pcmFromWav(readFileSync(path));
  if (w.sampleRate !== 16000 || w.channels !== 1 || w.bitsPerSample !== 16) throw new Error(`${path} must be 16 kHz mono int16`);
  return chunkPcm(w.pcm, PACKET_BYTES);
};

const redact = (text: string) => text.replace(/"(audio|delta)":"([A-Za-z0-9+/=]{200,})"/g, (_m, k, b) => `"${k}":"<base64 ${b.length} chars>"`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const frames: string[] = [];
const audioOut: Buffer[] = [];
const seen: ServerEvent[] = [];
const waiters: Array<{ match: (e: ServerEvent) => boolean; done: (e?: ServerEvent) => void }> = [];

const onEvent = (ev: ServerEvent, text: string) => {
  frames.push(redact(text));
  seen.push(ev);
  if (ev.kind === 'audio') audioOut.push(ev.pcm);
  if (ev.kind !== 'audio') console.log('←', ev.kind, ev.kind === 'other' ? ev.type : '', ev.kind === 'userText' || ev.kind === 'botText' ? ev.text : '');
  waiters.filter((w) => w.match(ev)).forEach((w) => { waiters.splice(waiters.indexOf(w), 1); w.done(ev); });
};

const waitFor = (match: (e: ServerEvent) => boolean, ms: number) =>
  new Promise<ServerEvent | undefined>((resolve) => {
    const w = { match, done: (e?: ServerEvent) => { clearTimeout(t); resolve(e); } };
    const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); resolve(undefined); }, ms);
    waiters.push(w);
  });

// Microphone simulator: one 20 ms packet per tick, real-time pace, silence when idle (keep-alive).
const startMic = (send: (ev: object) => void) => {
  const queue: Buffer[] = [];
  const silence = Buffer.alloc(PACKET_BYTES);
  let running = true;
  const t0 = performance.now();
  void (async () => {
    for (let n = 0; running; n++) {
      send(audioAppend(queue.shift() ?? silence));
      await sleep(Math.max(0, t0 + (n + 1) * 20 - performance.now()));
    }
  })();
  return { enqueue: (p: Buffer[]) => queue.push(...p), stop: () => { running = false; } };
};

const CHECK_HOMEWORK = {
  name: 'check_homework',
  description: '当孩子请你检查、批改或看看她的作业时调用。会拍照并批改作业，返回批改结果。',
  parameters: { type: 'object', properties: {}, required: [] },
};
const FAKE_RESULT = {
  score: '4/5',
  wrong: [{ question: '8 + 5 =', student_answer: '12', correct_answer: '13', explain_zh: '用凑十法：8 再要 2 就是 10，5 分成 2 和 3，10 加 3 是 13。' }],
  confirm_first: [],
};

const main = async () => {
  const apiKey = requireKey(loadConfig(process.env), 'doubao');
  const conn = await connectSeeduplex({ apiKey, onEvent, onClose: (c) => console.log('socket closed', c) });
  console.log('connected, logid', conn.logId());
  conn.send(sessionCreate({
    instructions: '你是喵老师，一只橘色小猫老师，耐心、温柔，说话简短。孩子7岁，一年级。默认说中文。',
    voice: 'zh_female_vv_uranus_bigtts', speed: -10, tools: [CHECK_HOMEWORK],
  }));
  const started = await waitFor((e) => e.kind === 'session' || e.kind === 'error', 10000);
  if (started?.kind !== 'session') throw new Error(`session not created: ${started?.kind === 'error' ? started.message : 'timeout'}`);
  const mic = startMic(conn.send);
  mic.enqueue(loadPcm(q1));
  await waitFor((e) => e.kind === 'responseDone', 30000);
  await sleep(1500);
  mic.enqueue(loadPcm(q2));
  const call = await waitFor((e) => e.kind === 'toolCalls' || e.kind === 'responseDone', 30000);
  if (call?.kind === 'toolCalls') {
    call.calls.forEach((c) => conn.send(toolResult(c.callId, FAKE_RESULT)));
    await waitFor((e) => e.kind === 'responseDone', 30000);
  }
  await sleep(1000);
  mic.stop();
  await conn.close();
  mkdirSync(fixtureDir, { recursive: true });
  writeFileSync(`${fixtureDir}spike-session.jsonl`, frames.join('\n') + '\n');
  writeFileSync(`${dataDir}reply.wav`, wavFromPcm(Buffer.concat(audioOut), OUTPUT_RATE));
  const kinds = seen.reduce<Record<string, number>>((m, e) => ({ ...m, [e.kind === 'other' ? e.type : e.kind]: (m[e.kind === 'other' ? e.type : e.kind] ?? 0) + 1 }), {});
  console.log('\nevent counts', kinds);
  console.log('usage', seen.filter((e) => e.kind === 'responseDone').map((e) => e.kind === 'responseDone' && e.usage));
  console.log('tool calls', seen.filter((e) => e.kind === 'toolCalls').map((e) => e.kind === 'toolCalls' && e.calls));
  console.log(`reply audio: ${(Buffer.concat(audioOut).length / 2 / OUTPUT_RATE).toFixed(1)} s → data/spike/reply.wav`);
};

try { requireSpend(process.env); } catch (e) { console.error((e as Error).message); process.exit(1); }
main().catch((e) => { console.error('SPIKE FAILED:', e.message); process.exit(1); });

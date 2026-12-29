import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toolResults } from '../../backend/src/voice/seeduplex/events';
import type { VoiceEvents } from '../../backend/src/voice/types';
import { FIXTURES } from './server';
import { hear, pickScript, SCRIPTS, scriptedVoice, SEG0, STALL_LINE, wavPcm } from './fake-voice-script';
import { NEW_PHOTO } from '../../backend/src/voice/relay';

const FRAME = 640; // 20 ms of 16 kHz int16, what the page sends
const tone = (ms: number, amp = 8000) => { const b = Buffer.alloc(ms * 32); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(Math.round(amp * Math.sin(i / 3)), i * 2); return b; };
const frames = (b: Buffer) => Array.from({ length: Math.ceil(b.length / FRAME) }, (_, k) => b.subarray(k * FRAME, (k + 1) * FRAME));
const utterances = (pcm: Buffer) => frames(pcm).reduce<{ seg: typeof SEG0; ms: number[] }>((acc, f) => {
  const r = hear(acc.seg, f);
  return { seg: r.seg, ms: r.utteranceMs === undefined ? acc.ms : [...acc.ms, r.utteranceMs] };
}, { seg: SEG0, ms: [] }).ms;
const wav = (name: string) => wavPcm(readFileSync(`${FIXTURES}/audio/${name}`));

describe('hear: utterances in the mic stream', () => {
  it('a loud stretch followed by 700 ms of quiet is one utterance, as long as the loud stretch', () => {
    expect(utterances(Buffer.concat([tone(1000), Buffer.alloc(800 * 32)]))).toEqual([1000]);
  });
  it('quiet alone is nothing, and a short pause inside speech does not split it', () => {
    expect(utterances(Buffer.alloc(2000 * 32))).toEqual([]);
    expect(utterances(Buffer.concat([tone(600), Buffer.alloc(300 * 32), tone(600), Buffer.alloc(800 * 32)]))).toEqual([1500]);
  });
  it('the synthetic lines: J4 opens long (picks the homework script), J5 short (picks the help script)', () => {
    const quiet = Buffer.alloc(1000 * 32);
    const [check] = utterances(Buffer.concat([wav('check.wav'), quiet]));
    const [tian] = utterances(Buffer.concat([wav('tian.wav'), quiet]));
    const first = SCRIPTS.filter((x) => !x.afterPhoto);
    expect(pickScript(first, check)?.name).toBe('homework');
    expect(pickScript(first, tian)?.name).toBe('help');
  });
  it('after a new photo (F6): J4 answers "是十三" (photo script), J5 asks "这个字怎么读" (photo-help script)', () => {
    const quiet = Buffer.alloc(1000 * 32);
    const photo = SCRIPTS.filter((x) => x.afterPhoto);
    expect(pickScript(photo, utterances(Buffer.concat([wav('thirteen.wav'), quiet]))[0])?.name).toBe('photo');
    expect(pickScript(photo, utterances(Buffer.concat([wav('read.wav'), quiet]))[0])?.name).toBe('photo-help');
  });
  it('R71 (J18): after a new photo, a long first line (check.wav) picks the stall script', { meta: { guards: ['R71.8'] } }, () => {
    const quiet = Buffer.alloc(1000 * 32);
    const photo = SCRIPTS.filter((x) => x.afterPhoto);
    expect(pickScript(photo, utterances(Buffer.concat([wav('check.wav'), quiet]))[0])?.name).toBe('photo-stall');
  });
});

describe('scriptedVoice: the voice model side of a Talk session', () => {
  const open = async () => {
    const got: { user: string[]; bot: string[]; tools: { callId: string; name: string; args: unknown }[] } = { user: [], bot: [], tools: [] };
    const on: Partial<VoiceEvents> = {
      userText: (t) => got.user.push(t), botText: (t) => got.bot.push(t), toolCalls: (c) => got.tools.push(...c),
    };
    const session = await scriptedVoice().open({ instructions: '', voice: 'v', speed: 0 }, on);
    const say = (pcm: Buffer) => frames(Buffer.concat([pcm, Buffer.alloc(1000 * 32)])).forEach((f) => session.sendAudio(f));
    return { got, session, say };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));

  it('J4: hears the request, calls check_homework, and asks about the reading the tool result says to confirm', async () => {
    const { got, session, say } = await open();
    say(wav('check.wav'));
    expect(got.user).toEqual([SCRIPTS[0].turns[0].child]);
    expect(got.tools).toEqual([expect.objectContaining({ name: 'check_homework' })]);
    session.sendRaw(toolResults([{ callId: got.tools[0].callId, output: { confirm_first: [{ id: 2, question: '7 + 6 =', read_as: '12' }] } }]));
    await settle();
    expect(got.bot).toEqual(['我看到第 2 题你写的是 12，对吗？']);
    say(wav('thirteen.wav'));
    expect(got.tools[1]).toMatchObject({ name: 'record_attempt', args: { source: 'homework', id: 2, answer: '13' } });
    session.sendRaw(toolResults([{ callId: got.tools[1].callId, output: { right: true } }]));
    await settle();
    expect(got.bot[1]).toMatch(/13/);
  });

  it('J5: a short question shows the writing, and a help question gets an answer, not a mark', async () => {
    const { got, session, say } = await open();
    say(wav('tian.wav'));
    expect(got.tools).toEqual([expect.objectContaining({ name: 'show_writing', args: { text: '田', kind: 'hanzi' } })]);
    session.sendRaw(toolResults([{ callId: got.tools[0].callId, output: { shown: true } }]));
    await settle();
    say(wav('check.wav'));
    expect(got.tools[1]).toMatchObject({ name: 'check_homework' });
    session.sendRaw(toolResults([{ callId: got.tools[1].callId, output: { confirm_first: [{ id: 2, read_as: '12' }] } }]));
    await settle();
    say(wav('read.wav'));
    // P2 review #10: the help question is asked while item 2 of a checked sheet waits for an answer, so saving it would show.
    expect(got.tools[2]).toMatchObject({ name: 'record_attempt', args: { source: 'homework', id: 2, answer: '这个字怎么读' } });
    session.sendRaw(toolResults([{ callId: got.tools[2].callId, output: { not_an_answer: true } }]));
    await settle();
    expect(got.bot[2]).toMatch(/tián/);
  });

  it('F6 (R62): a session opened for a new photo opens by confirming its first unsure reading, then takes her answer', { meta: { guards: ['R62.5'] } }, async () => {
    const got: string[] = []; const tools: { name: string }[] = [];
    const sheet = { confirm_first: [{ id: 2, question: '7 + 6 =', read_as: '12' }] };
    const instructions = `persona\n${NEW_PHOTO}…\n${JSON.stringify(sheet)}`;
    const session = await scriptedVoice().open({ instructions, voice: 'v', speed: 0 }, { botText: (t) => got.push(t), toolCalls: (c) => tools.push(...c) });
    await settle();
    expect(got).toEqual(['我看到第 2 题你写的是 12，对吗？']);
    frames(Buffer.concat([wavPcm(readFileSync(new URL('../fixtures/audio/thirteen.wav', import.meta.url))), Buffer.alloc(1000 * 32)])).forEach((f) => session.sendAudio(f));
    expect(tools).toEqual([expect.objectContaining({ name: 'record_attempt' })]);
  });
  it('a tool result for another call is ignored', async () => {
    const { got, session, say } = await open();
    say(wav('tian.wav'));
    session.sendRaw(toolResults([{ callId: 'someone-else', output: { shown: true } }]));
    await settle();
    expect(got.bot).toEqual([]);
  });
});

describe('R71 (J18): a stalled session', () => {
  it('shows her line as unfinished and then says nothing at all', { meta: { guards: ['R71.7'] } }, async () => {
    const events: string[] = [];
    const on: Partial<VoiceEvents> = {
      userText: (t, final) => events.push(`user:${final}:${t}`), botText: (t) => events.push(`bot:${t}`),
      toolCalls: () => events.push('tool'), audio: () => events.push('audio'),
    };
    const sheet = { confirm_first: [{ id: 2, question: '7 + 6 =', read_as: '12' }] };
    const session = await scriptedVoice().open({ instructions: `${NEW_PHOTO}\n${JSON.stringify(sheet)}`, voice: 'v', speed: 0 }, on);
    await new Promise((r) => setTimeout(r, 30));
    events.length = 0; // the opener
    frames(Buffer.concat([wav('check.wav'), Buffer.alloc(1000 * 32)])).forEach((f) => session.sendAudio(f));
    await new Promise((r) => setTimeout(r, 30));
    expect(events).toEqual([`user:false:${STALL_LINE}`]);
  });
});

it('B12 reading transcripts arrive without check_answer tool calls', async () => {
  const got: string[] = [];
  const tools: unknown[] = [];
  const session = await scriptedVoice().open({ instructions: '', voice: 'v', speed: 0,
    tools: [{ name: 'get_method', description: '', parameters: { properties: { n: { type: 'integer' } } } }] }, {
    userText: text => got.push(text), toolCalls: calls => tools.push(...calls),
  });
  const loud = Buffer.alloc(32000); loud.fill(100);
  for (let i = 0; i < 3; i++) { session.sendAudio(loud); session.sendAudio(Buffer.alloc(24000)); }
  expect(got).toEqual(['cat', '这个答案对吗', '下一题']);
  expect(tools).toEqual([]);
  await session.close();
});

it('J11 action scripts emit only child transcripts so the real reading kit decides navigation and help', async () => {
  const got: string[] = [];
  const tools: unknown[] = [];
  const session = await scriptedVoice().open({ instructions: 'Amy likes oranges very much', voice: 'v', speed: 0,
    tools: [{ name: 'check_answer', description: '', parameters: {} }] }, {
    userText: text => got.push(text), toolCalls: calls => tools.push(...calls),
  });
  const loud = Buffer.alloc(32000); loud.fill(100);
  for (let i = 0; i < 5; i++) { session.sendAudio(loud); session.sendAudio(Buffer.alloc(24000)); }
  expect(got).toEqual(['Orange', 'before 是什么意思', 'Yes.', 'Orange', 'Yes, next one.']);
  expect(tools).toEqual([]);
  await session.close();
});

it('J11 fake voice respects synchronous interruption of its natural response during a controlled answer', { meta: { guards: ['R141.1'] } }, async () => {
  const spoken: string[] = [];
  let session: Awaited<ReturnType<ReturnType<typeof scriptedVoice>['open']>>;
  session = await scriptedVoice().open({ instructions: 'Amy likes oranges very much', voice: 'v', speed: 0,
    tools: [{ name: 'check_answer', description: '', parameters: {} }] }, {
    userText: () => { session.interrupt(); session.say('Controlled answer.'); },
    botText: text => spoken.push(text),
  });
  const loud = Buffer.alloc(32000); loud.fill(100);
  session.sendAudio(loud); session.sendAudio(Buffer.alloc(24000));
  await new Promise(resolve => setTimeout(resolve, 30));
  expect(spoken).toEqual(['Controlled answer.']);
  await session.close();
});

describe('T107 review N14: a help line spoken before any answer', () => {
  const tools = [{ name: 'check_answer', description: '', parameters: {} }];
  const said = async (instructions: string) => {
    const got: string[] = [];
    const session = await scriptedVoice().open({ instructions, voice: 'v', speed: 0, tools }, { userText: text => got.push(text) });
    const loud = Buffer.alloc(32000); loud.fill(100);
    session.sendAudio(loud); session.sendAudio(Buffer.alloc(24000));
    await session.close();
    return got;
  };

  it('the worksheet session focused on question 2 first asks what the sentence means, so the real kit saves a help', { meta: { guards: ['R209.1'] } }, async () => {
    expect(await said('Amy likes oranges very much {"at":2}')).toEqual(['什么意思呀？']);
  });

  it('the same worksheet focused on question 4 keeps the answer-first action script', { meta: { guards: ['R209.2'] } }, async () => {
    expect(await said('Amy likes oranges very much {"at":4}')).toEqual(['Orange']);
  });

  it('the same worksheet focused on question 3 scripts a wrong letter, refusal, and right letter', async () => {
    const got: string[] = [];
    const session = await scriptedVoice().open({ instructions: 'Amy likes oranges very much {"at":3}', voice: 'v', speed: 0, tools }, { userText: text => got.push(text) });
    const loud = Buffer.alloc(32000); loud.fill(100);
    for (let i = 0; i < 3; i++) { session.sendAudio(loud); session.sendAudio(Buffer.alloc(24000)); }
    await session.close();
    expect(got).toEqual(['o', 'no', 'p']);
  });
});

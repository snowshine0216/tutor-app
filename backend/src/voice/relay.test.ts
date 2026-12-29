import { describe, it, expect, vi } from 'vitest';
import { parseClientMessage, startRelay } from './relay';
import { fakeVoice, FAKE_USAGE } from './fake-provider';
import { parseLesson } from '../brain/reading';
import { readingKit } from './tools/reading';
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

describe('v0.6.1 relay: one photo = one conversation (F6), her answer is not a command (F7)', () => {
  const sheet = { worksheetId: 'w1', subject: 'math', title: '口算', skipped: [],
    items: [{ question: '8+5=', student_answer: '13', read_confidence: 0.9, correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } }] };
  const english = { worksheetId: 'w2', subject: 'english', title: 'My school', notes: ['知识点总结 Where are you from? → I am from …'],
    items: [{ n: 1, question: 'Where are you from?', options: ['I am from Canada.', 'I live in China.'], student_answer: 'I am from Canada.', read_confidence: 0.95, correct_answer: 'I am from Canada.', is_correct: true, check: { kind: 'none' } }] };
  const sheetMsg = (sh: object) => JSON.stringify({ type: 'sheet', reply: { ok: true, sheet: sh } });
  const deps = (saved: AttemptInput[][]) => ({
    practice: async () => { throw new Error('unused'); }, learner: () => summarize([], new Date()), save: (l: AttemptInput[]) => { saved.push(l); },
  });

  it('parses the sheet message', () => {
    expect(parseClientMessage(sheetMsg(english))).toMatchObject({ type: 'sheet', reply: { ok: true } });
  });
  it('F6 (R62): a new photo saves the old sheet, closes the old session and opens a clean one that knows only the new sheet', { meta: { guards: ['R62.1'] } }, async () => {
    const f = fakeVoice(); const b = browser(); const saved: AttemptInput[][] = [];
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps(saved) });
    r.onText(sheetMsg(sheet));
    await sleep(5);
    expect(f.opened).toHaveLength(2);
    expect(f.opened[1].instructions).toContain('口算');
    f.emit().toolCalls?.([{ callId: 'h', name: 'record_attempt', args: { source: 'homework', id: 1, answer: '13' } }]);
    await sleep(5);
    r.onText(sheetMsg(english));
    await sleep(5);
    expect(saved).toEqual([[expect.objectContaining({ question: '8+5=', worksheetId: 'w1' })]]); // the first sheet, saved once
    expect(f.closed()).toBe(2);
    expect(f.opened).toHaveLength(3);
    expect(f.opened[2].instructions).toContain('My school');
    expect(f.opened[2].instructions).not.toContain('口算');
    expect(f.opened[2].instructions).toContain('teach_first');
    expect(b.json.filter((m) => m.type === 'reset')).toHaveLength(2);
    const reset = b.json.findLastIndex((m) => m.type === 'reset');
    expect(b.json.slice(reset)).toContainEqual(expect.objectContaining({ type: 'show', view: 'sheet', title: 'My school', notes: english.notes }));
    expect(f.said.at(-1)).toMatch(/key points/);
    await r.onClose();
    expect(saved).toHaveLength(2);
  });
  it('H2 (R70): the sheet of a new photo and the opener reach the voice model with English numbers spelled', { meta: { guards: ['R70.4'] } }, async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps([]) });
    const cards = { ...english, notes: [], items: [{ ...english.items[0], question: 'Tom has 8 cards.', options: ['I have 2 cards.', 'I have 10 cards.'] }] };
    r.onText(sheetMsg(cards));
    await sleep(5);
    expect(f.opened[1].instructions).toContain('Tom has eight cards.');
    expect(f.opened[1].instructions).toContain('I have ten cards.');
    expect(f.opened[1].instructions).not.toContain('Tom has 8 cards');
    expect(f.said.at(-1)).toContain('question one');
  });
  it('F6 (R62): events of the retired session never reach the page', { meta: { guards: ['R62.2'] } }, async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps([]) });
    const old = f.emit();
    r.onText(sheetMsg(english));
    await sleep(5);
    const before = b.json.length;
    old.botText?.('old sheet talk', true);
    expect(b.json.length).toBe(before);
  });
  it('F6: a broken sheet message is an error and keeps the session', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps([]) });
    r.onText(JSON.stringify({ type: 'sheet', reply: { nonsense: 1 } }));
    await sleep(5);
    expect(f.opened).toHaveLength(1);
    expect(b.json).toContainEqual(expect.objectContaining({ type: 'error' }));
  });
  it('F7 (R58): after she said an option of the sheet, check_homework asks the page for no photo', { meta: { guards: ['R58.4'] } }, async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools: deps([]) });
    r.onText(sheetMsg(english));
    await sleep(5);
    f.emit().userText?.('I live in China.', true);
    f.emit().toolCalls?.([{ callId: 'x', name: 'check_homework', args: {} }]);
    await sleep(5);
    expect(f.raw.at(-1)).toMatchObject({ items: [{ call_id: 'x', content: [{ text: expect.stringContaining('not_a_request') }] }] });
  });
});

describe('R71 (I2): the relay logs each voice session by id, never what was said', () => {
  it('logs ready (plain and photo) and the end with the session id; no transcript, reply or sheet in any field', { meta: { guards: ['R71.4'] } }, async () => {
    const f = fakeVoice(); const b = browser(); const lines: Array<{ event: string; fields: Record<string, unknown> }> = [];
    const log = (event: string, fields: Record<string, unknown> = {}) => lines.push({ event, fields });
    const tools = { practice: async () => { throw new Error('unused'); }, learner: () => summarize([], new Date()), save: () => undefined };
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), tools, log });
    f.emit().userText?.('我的秘密话', true); f.emit().botText?.('老师的回答', true);
    r.onText(JSON.stringify({ type: 'sheet', reply: { ok: true, sheet: { worksheetId: 'w9', subject: 'math', title: '口算秘密', items: [{ question: '8+5=', student_answer: '13', read_confidence: 0.9, correct_answer: '13', is_correct: true, check: { kind: 'arith', expr: '8+5' } }] } } }));
    await sleep(5);
    f.emit().log?.('voice connected', { logid: 'L1', reconnect: 0 });
    await r.onClose();
    expect(lines.map((x) => x.event)).toEqual(['voice session ready', 'voice session ready', 'voice connected', 'voice session ended']);
    expect(lines[0].fields).toEqual({ sessionId: 'fake-session', photo: false });
    expect(lines[1].fields).toEqual({ sessionId: 'fake-session', photo: true });
    expect(lines[2].fields).toEqual({ sessionId: 'fake-session', logid: 'L1', reconnect: 0 });
    expect(JSON.stringify(lines)).not.toMatch(/秘密|老师的回答/);
  });
});


describe('D69 relay: a 拍照读题 session has its own tool kit', () => {
  it('declares the kit tools only and answers the model with the kit result', async () => {
    const f = fakeVoice(); const b = browser();
    const kit = { specs: [{ name: 'check_answer', description: 'd', parameters: {} }], run: async (calls: readonly { callId: string }[]) => calls.map((c) => ({ callId: c.callId, output: { right: true } })) };
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date(), kit });
    expect(f.opened[0].tools?.map((t) => t.name)).toEqual(['check_answer']);
    f.emit().toolCalls?.([{ callId: 'c1', name: 'check_answer', args: { n: 1, answer: 'grandfather' } }]);
    await sleep(5);
    expect(f.raw[0]).toMatchObject({ type: 'conversation.item.create', items: [{ call_id: 'c1', role: 'tool' }] });
    expect(b.json).toContainEqual({ type: 'toolDone', names: ['check_answer'], callIds: ['c1'] });
    await r.onClose();
  });
});

describe('D70 relay: say', () => {
  it('numbers in an English line the page asks the tutor to say are spelled (H2)', async () => {
    const f = fakeVoice(); const b = browser();
    const r = await startRelay({ socket: b.socket, provider: f.provider, settings, record: () => undefined, now: () => new Date() });
    r.onText(JSON.stringify({ type: 'say', text: 'Question 2. I have 8 cards.' }));
    expect(f.said).toContain('Question two. I have eight cards.');
    await r.onClose();
  });
});

it('R82 speaks only the translation until a method is requested and advances once per final turn', { meta: { guards: ['R82.1'] } }, async () => {
  const f = fakeVoice({silent:true});
  const b = browser();
  const translation = '汤姆有八张卡片，送出两张，还剩几张？';
  const r = await startRelay({ socket:b.socket,provider:f.provider,settings,record:()=>{},now:()=>new Date(),
    tools:{save:()=>{}, learner:()=>summarize([],new Date()),practice:async()=>{throw Error()}} });
  r.onText(JSON.stringify({type:'sheet',reply:{ok:true,sheet:{subject:'math',title:'Cards',worksheetId:'cards',items:[
    {n:1,question:'Tom gives away 2 of 8 cards. How many remain?',translation,student_answer:'',correct_answer:'6',is_correct:false,check:{kind:'arith',expr:'8-2'}},
  ]}}}));
  await sleep(5);
  f.emit().userText?.('怎么做',false);
  for (const text of ['请读题','What does it mean?', '我不懂', '这题怎么做？', '我画好了，下一步呢？', '题目是什么意思']) f.emit().userText?.(text,true);
  expect(f.said.slice(1)).toEqual([translation,translation,translation,expect.stringContaining('画'),expect.stringContaining('划掉'),translation]);
  await r.onClose();
});

it('R84 discards late model captions and tools after a controlled turn, then resumes on the next question', { meta: { guards: ['R84.1'] } }, async () => {
  const f = fakeVoice({silent:true});
  const b = browser();
  const r = await startRelay({socket:b.socket,provider:f.provider,settings,record:()=>{},now:()=>new Date(),
    kit:{specs:[],run:async()=>[],guide:t=>t==='读题'?'汤姆有几张卡片？':undefined}});
  f.emit().userText?.('读题',true);
  f.emit().botText?.('Tom has',false);
  f.emit().toolCalls?.([{name:'check_answer',callId:'late',args:{}}]);
  f.emit().audioDone?.();
  f.emit().userText?.('我的答案是六',true);
  f.emit().botText?.('答对啦！',true);
  expect(b.json.filter(x=>x.type==='botText').map(x=>x.text)).toEqual(['汤姆有几张卡片？','答对啦！']);
  expect(b.json.some(x=>x.type==='tool')).toBe(false);
  await r.onClose();
});

it('falls back to directAnswer when the child gives a bare option answer and the voice model stays silent', { meta: { guards: ['R89.2'] } }, async () => {
  const f = fakeVoice({ silent: true });
  const b = browser();
  const r = await startRelay({
    socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
    fallbackDelayMs: 20,
    kit: {
      specs: [], run: async () => [],
      directAnswer: (text) => (text === 'Yes, I am' ? 'Not quite, "Yes, I am" does not fit. Do you understand?' : undefined),
    },
  });
  f.emit().userText?.('Yes, I am', true);
  await sleep(40);
  expect(b.json).toContainEqual({ type: 'botText', text: 'Not quite, "Yes, I am" does not fit. Do you understand?', done: true });
  expect(f.said).toContain('Not quite, "Yes, I am" does not fit. Do you understand?');
  await r.onClose();
});

it('auto-advances to the next question on Yes after Shall we do the next one and sends warning on asrFailed', { meta: { guards: ['R92.2'] } }, async () => {
  const f = fakeVoice({ silent: true });
  const b = browser();
  const r = await startRelay({
    socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
    initialFocus: 1,
    kit: {
      specs: [], run: async () => [],
      autoAdvance: (text, focus, lastBot) => (focus === 1 && /next one/i.test(lastBot ?? '') && /^yes$/i.test(text)
        ? { nextN: 2, speak: 'Question 2. My aunt lives in Canada.' }
        : undefined),
    },
  });
  f.emit().asrFailed?.();
  expect(b.json).toContainEqual(expect.objectContaining({ type: 'warning', code: 'asr_failed' }));
  f.emit().botText?.('Great job! Shall we do the next one?', true);
  f.emit().userText?.('Yes', true);
  expect(b.json).toContainEqual({ type: 'show', view: 'nextQuestion', n: 2 });
  expect(f.said).toContain('Question two. My aunt lives in Canada.');
  await r.onClose();
});

describe('photo-reading relay turn control, focus echo, interim recognition, and live auto toggle', () => {
  it('delivers server-verified verdict once even when the voice model emits a wrong unsolicited hint or duplicate check_answer', { meta: { guards: ['R124.3'] } }, async () => {
    const f = fakeVoice({ silent: true });
    const b = browser();
    let toolRuns = 0;
    const r = await startRelay({
      socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
      initialFocus: 1,
      kit: {
        specs: [{ name: 'check_answer', description: 'check', parameters: {} }],
        run: async (calls) => { toolRuns += 1; return calls.map((c) => ({ callId: c.callId, output: { right: true } })); },
        directAnswer: (text) => (text === 'P 对吗' ? 'Great job, "p" is right! Shall we do the next one?' : undefined),
      },
    });
    f.emit().userText?.('P 对吗', true);
    // Unsolicited wrong model hint & duplicate late tool call must be discarded!
    f.emit().botText?.('Look at sou___ again. What letter is missing?', true);
    f.emit().toolCalls?.([{ callId: 'dup1', name: 'check_answer', args: { n: 1, answer: 'p' } }]);
    await sleep(10);
    expect(b.json.filter((m) => m.type === 'botText').map((m) => m.text)).toEqual([
      'Great job, "p" is right! Shall we do the next one?',
    ]);
    expect(toolRuns).toBe(0);
    await r.onClose();
  });

  it('ignores interim Yes, advances once on final Yes, keeps focus echo from cancelling new audio, and acknowledges live auto toggle', { meta: { guards: ['R126.2'] } }, async () => {
    const f = fakeVoice({ silent: true });
    const b = browser();
    let autoState = false;
    const focused: number[] = [];
    const r = await startRelay({
      socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
      initialFocus: 1,
      focus: (n) => focused.push(n),
      kit: {
        specs: [], run: async () => [],
        setAutoNext: (on) => { autoState = on; },
        autoAdvance: (text, focus, lastBot) => (focus === 1 && /next one|understand/i.test(lastBot ?? '') && /^yes$/i.test(text)
          ? { nextN: 2, speak: 'Question 2. Look and complete: sou___' }
          : undefined),
      },
    });
    // Live auto toggle acknowledged without reconnecting
    r.onText(JSON.stringify({ type: 'auto', enabled: true }));
    expect(autoState).toBe(true);
    expect(b.json).toContainEqual({ type: 'autoAck', enabled: true });

    // Interim "Yes" does NOT advance
    f.emit().botText?.('Great job! Shall we do the next one?', true);
    f.emit().userText?.('Yes', false);
    expect(b.json.some((m) => m.type === 'show' && m.view === 'nextQuestion')).toBe(false);

    // Final "Yes" advances once and starts reading Question 2
    f.emit().userText?.('Yes', true);
    expect(b.json.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(1);
    const cancelsBeforeEcho = f.raw.filter((x) => (x as { type?: string }).type === 'response.cancel').length;

    // Focus echo for the already-active question 2 must NOT cancel the new audio
    r.onText(JSON.stringify({ type: 'focus', n: 2 }));
    const cancelsAfterEcho = f.raw.filter((x) => (x as { type?: string }).type === 'response.cancel').length;
    expect(cancelsAfterEcho).toBe(cancelsBeforeEcho);
    expect(focused).toEqual([2]);
    await r.onClose();
  });

  it('F6: discards stale audio leaked from a cancelled reply after a controlled turn and preserves silent-reply recovery until audioStarted', { meta: { guards: ['R132.1'] } }, async () => {
    const f = fakeVoice({ silent: true });
    const b = browser();
    const r = await startRelay({
      socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
      initialFocus: 1,
      kit: {
        specs: [], run: async () => [],
        resolveTurn: (text) => (text === 'P 对吗' ? { kind: 'reply', speak: 'Great job, "p" is right!' } : { kind: 'continue' }),
      },
    });
    f.emit().userText?.('P 对吗', true);
    // Late audio and audioDone leaked from the cancelled provider reply BEFORE audioStarted of the new reply
    f.emit().audio?.(Buffer.alloc(480, 9));
    f.emit().audioDone?.();
    expect(b.bin).toHaveLength(0);
    expect(b.json.filter((m) => m.type === 'audioDone')).toHaveLength(0);
    // If the new reply remains silent after late cancelled audio is dropped, silent-reply recovery still fires
    vi.useFakeTimers();
    try {
      f.emit().userText?.('P 对吗', true);
      f.emit().audio?.(Buffer.alloc(480, 9));
      expect(b.bin).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(8100);
      expect(b.json).toContainEqual(expect.objectContaining({ type: 'warning', code: 'response_timeout' }));
    } finally {
      vi.useRealTimers();
    }
    // Only after audioStarted for the new reply does audio and audioDone reach the browser
    f.emit().audioStarted?.();
    f.emit().audio?.(Buffer.alloc(480, 5));
    f.emit().audioDone?.();
    expect(b.bin).toHaveLength(1);
    expect(b.bin[0][0]).toBe(5);
    expect(b.json.filter((m) => m.type === 'audioDone')).toHaveLength(1);
    await r.onClose();
  });

  it('drives the real readingKit through startRelay across Yes, No, partial speech, manual focus, and spaced spelling with single audio starts', { meta: { guards: ['R130.3'] } }, async () => {
    const f = fakeVoice({ silent: true });
    const b = browser();
    const lesson = { id: 'real-kit', ...parseLesson(JSON.stringify({
      subject: 'english',
      questions: [
        { label: '1', kind: 'fill', sentence: 'Mia likes oranges. What fruit does Mia like? ____', options: [], meaning: '喜欢什么水果？', prompt: '填什么？', answer: 'orange' },
        { label: '2', kind: 'fill', sentence: 'Write the missing letter. s o u ____ . Have some more ____, please.', options: [], meaning: '补全单词 soup', prompt: '缺哪个字母？', answer: 'p' },
      ],
    })) };
    let focus = 1;
    const answers: Array<[number, string]> = [];
    const helps: Array<[number, string]> = [];
    const r = await startRelay({
      socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
      initialFocus: focus,
      focus: (n) => { focus = n; },
      kit: readingKit(lesson, { judgeAnswers: true,
        autoNext: false,
        focus: () => focus,
        onAnswer: (n, a) => answers.push([n, a]),
        onHelp: (n, t) => helps.push([n, t]),
      }),
    });
    // Partial speech does not trigger grading or navigation
    f.emit().userText?.('Orange', false);
    expect(f.said).toEqual([]);
    // Final Orange -> single praise reply
    f.emit().userText?.('Orange', true);
    expect(f.said).toHaveLength(1);
    expect(f.said[0]).toMatch(/Great job.*orange/i);
    // Partial Yes does not advance
    f.emit().userText?.('Yes', false);
    expect(focus).toBe(1);
    // Final Yes -> advances once to Q2 and speaks Q2 once; focus echo does not cancel
    f.emit().userText?.('Yes.', true);
    expect(focus).toBe(2);
    expect(b.json.filter((m) => m.type === 'show' && m.view === 'nextQuestion')).toHaveLength(1);
    expect(f.said).toHaveLength(2);
    expect(f.said[1]).toContain('Question two');
    r.onText(JSON.stringify({ type: 'focus', n: 2 }));
    // Answer Q2 with P 对吗 -> single final praise without next-question prompt
    f.emit().userText?.('P 对吗？', true);
    expect(f.said).toHaveLength(3);
    expect(f.said[2]).toMatch(/Great job/i);
    expect(f.said[2]).not.toMatch(/next one/i);
    // Only the two actual answers reached onAnswer (zero Yes/navigation rows)
    expect(answers).toEqual([[1, 'orange'], [2, 'p']]);
    expect(helps).toEqual([]);
    await r.onClose();
  });

  it('F6: focus-before-say keeps the silent-reply deadline armed across the subsequent focus echo', { meta: { guards: ['R134.3', 'R136.3'] } }, async () => {
    vi.useFakeTimers();
    const f = fakeVoice({ silent: true });
    const b = browser();
    const r = await startRelay({
      socket: b.socket, provider: f.provider, settings, record: () => {}, now: () => new Date(),
      initialFocus: 1,
    });
    try {
      r.onText(JSON.stringify({ type: 'focus', n: 2 }));
      r.onText(JSON.stringify({ type: 'say', text: 'Question 2.' }));
      r.onText(JSON.stringify({ type: 'focus', n: 2 })); // React effect echo
      // D6: Late Q1 audio arriving before Q2 audioStarted must be discarded and NOT cancel Q2's 8s deadline
      f.emit().audio?.(Buffer.alloc(480, 7));
      expect(b.bin).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(8100);
      expect(b.json).toContainEqual(expect.objectContaining({ type: 'warning', code: 'response_timeout' }));
    } finally {
      vi.useRealTimers();
      await r.onClose();
    }
  });
});

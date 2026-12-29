// Scripted fake voice for the Talk journeys (J4, J5): the voice model's side of a conversation, driven by the
// child's injected mic audio (qa/e2e/journeys/mic.ts). It hears an utterance (loud frames, then 700 ms of quiet),
// picks the script by the length of the session's first utterance (like scripted brain replies by photo size), and for
// each turn shows her line as a caption, calls the turn's tool, waits for the tool result the relay sends back, and
// answers with a line built from that result. Pure parts: hear, pickScript, toolOutput; scriptedVoice is the I/O edge.
import type { VoiceEvents, VoiceProvider, VoiceSession } from '../../backend/src/voice/types';
import { FAKE_USAGE } from '../../backend/src/voice/fake-provider';
import { actionScripts } from './fake-reading-actions';
import { NEW_PHOTO } from '../../backend/src/voice/relay';

export type Seg = { inSpeech: boolean; speechMs: number; quietMs: number };
export const SEG0: Seg = { inSpeech: false, speechMs: 0, quietMs: 0 };
const LOUD_RMS = 500; // int16; the injected mic is exact zeros between lines
const END_QUIET_MS = 700; // longer than the pauses inside a TTS sentence

const rms = (pcm: Buffer): number => {
  const n = Math.floor(pcm.length / 2);
  if (!n) return 0;
  const sum = Array.from({ length: n }, (_, i) => pcm.readInt16LE(i * 2) ** 2).reduce((a, b) => a + b, 0);
  return Math.sqrt(sum / n);
};

/** One 16 kHz int16 frame in; an utterance's length out when 700 ms of quiet ends it. */
export const hear = (s: Seg, frame: Buffer): { seg: Seg; utteranceMs?: number } => {
  const ms = frame.length / 32;
  const loud = rms(frame) > LOUD_RMS;
  if (!s.inSpeech) return { seg: loud ? { inSpeech: true, speechMs: ms, quietMs: 0 } : s };
  if (loud) return { seg: { inSpeech: true, speechMs: s.speechMs + s.quietMs + ms, quietMs: 0 } };
  const quietMs = s.quietMs + ms;
  return quietMs >= END_QUIET_MS ? { seg: SEG0, utteranceMs: s.speechMs } : { seg: { ...s, quietMs } };
};

/** The PCM samples of a WAV file (its "data" chunk). */
export const wavPcm = (wav: Buffer): Buffer => {
  const at = wav.indexOf('data', 12, 'latin1');
  return at < 0 ? Buffer.alloc(0) : wav.subarray(at + 8, at + 8 + wav.readUInt32LE(at + 4));
};

type Out = Record<string, unknown> | undefined;
export type Turn = { child: string; tool?: { name: string; args?: Record<string, unknown> }; reply: (out: Out) => string };
// afterPhoto: a script for a session opened for a new photo (F6). Such a session opens by confirming the sheet's first
// unsure reading, then picks among the afterPhoto scripts by her first line, like any session.
// stall (R71, J18): she is heard, her line is shown unfinished, and then nothing ever comes (a link that carries nothing).
export type Script = { name: string; minFirstMs: number; turns: readonly Turn[]; afterPhoto?: true; stall?: true };
export const STALL_LINE = 'yes go on';

const firstToConfirm = (out: Out) => (out?.confirm_first as { id: number; read_as: string }[] | undefined)?.[0];

const confirmLine = (out: Out) => {
  const c = firstToConfirm(out);
  const skipped = out?.skipped as string[] | undefined;
  const points = out?.points as unknown[] | undefined;
  const items = out?.items as unknown[] | undefined;
  if (points?.length && !items?.length) {
    return out?.subject === 'english'
      ? "Let's learn the key points on this page one by one. Ready?"
      : '这一页只有知识点，我们一个一个来学，好吗？';
  }
  if (c) return `我看到第 ${c.id} 题你写的是 ${c.read_as}，对吗？`;
  if (skipped?.length) return `${skipped.join('、')}，请补拍。`;
  return String(out?.error ?? '我们一起看看这张作业吧。');
};
const CONFIRM_13: Turn = {
  child: '是十三。', tool: { name: 'record_attempt', args: { source: 'homework', id: 2, answer: '13' } },
  reply: (out) => (out?.right ? '对啦，是 13！这张作业全对，真棒！' : '我们再一起看看这一题。'),
};
// Asked while item 2 waits for her answer: if it were taken as one, it would be saved (P2 review #10).
const READ_HELP: Turn = {
  child: '这个字怎么读？', tool: { name: 'record_attempt', args: { source: 'homework', id: 2, answer: '这个字怎么读' } },
  reply: (out) => (out?.not_an_answer ? '这个字读 tián，田地的田。你跟我读一遍：tián。' : '我们先把题目读一读。'),
};
const CHECK: Turn = { child: '喵老师，帮我看看今天的数学作业，好不好呀？', tool: { name: 'check_homework' }, reply: confirmLine };

// The child's lines are qa/fixtures/audio/*.wav (make-audio.py); sheet-1.png reads item 2 as 12 at confidence 0.6.
export const SCRIPTS: readonly Script[] = [
  {
    name: 'homework', minFirstMs: 2500, turns: [
      CHECK,
      CONFIRM_13,
    ],
  },
  {
    name: 'help', minFirstMs: 0, turns: [
      { child: '田字怎么写？', tool: { name: 'show_writing', args: { text: '田', kind: 'hanzi' } }, reply: () => '看屏幕，田字一共五笔：先写左边的竖，再写横折，然后中间的横和竖，最后封口的横。' },
      CHECK,
      READ_HELP,
    ],
  },
  { name: 'photo', minFirstMs: 0, afterPhoto: true, turns: [CONFIRM_13] }, // thirteen.wav (≈ 0.8 s of speech)
  { name: 'photo-help', minFirstMs: 950, afterPhoto: true, turns: [READ_HELP] }, // read.wav (≈ 1.1 s of speech)
  { name: 'photo-stall', minFirstMs: 2500, afterPhoto: true, stall: true, turns: [] }, // check.wav after a photo (J18)
];

export const pickScript = (scripts: readonly Script[], firstMs: number): Script | undefined =>
  [...scripts].sort((a, b) => b.minFirstMs - a.minFirstMs).find((s) => firstMs >= s.minFirstMs);

/** The output the relay sent back for one tool call (a Seeduplex conversation.item.create), if this event has it. */
export const toolOutput = (ev: object, callId: string | undefined): Out | null => {
  const items = (ev as { type?: string; items?: { call_id?: string; content?: { text?: string }[] }[] }).items ?? [];
  const hit = callId ? items.find((it) => it.call_id === callId) : undefined;
  const text = hit?.content?.[0]?.text;
  return text === undefined ? null : (JSON.parse(text) as Out);
};

/** The sheet a session for a new photo was opened with (the last line of its instructions, relay.ts withSheet). */
export const photoSheet = (instructions: string): Out | null =>
  (instructions.includes(NEW_PHOTO) ? (JSON.parse(instructions.slice(instructions.lastIndexOf('\n') + 1)) as Out) : null);

type Live = { seg: Seg; script?: Script; turn: number; calls: number; waiting?: { callId: string; reply: Turn['reply'] } };

const READING_SCRIPTS: readonly Script[] = [
      { name: 'reading-first-answer', minFirstMs: 0, turns: [
        { child: 'apple', reply: () => 'Try again. Which one is a pet?' },
        { child: 'cat', reply: () => 'Cat is a pet. Shall we try another one?' },
      ] },
      { name: 'reading-no-judging', minFirstMs: 950, turns: [
        { child: 'cat', reply: () => 'Provider fallback.' },
        { child: '这个答案对吗', reply: () => 'Provider fallback.' },
        { child: '下一题', reply: () => 'Provider fallback.' },
      ] },
      { name: 'reading-yes-advance', minFirstMs: 2500, turns: [
        { child: 'cat', reply: () => 'Great job!' },
        { child: 'Yes.', reply: () => 'Moving on.' },
      ] },
    ];

const sessionScripts = (opts: Parameters<VoiceProvider['open']>[0], scripts: readonly Script[], sheet: boolean) => {
  const reading = opts.tools?.some(t => t.name === 'check_answer' ||
    (t.name === 'get_method' && Object.hasOwn(t.parameters.properties ?? {}, 'n')));
  if (!reading) return scripts.filter(x => Boolean(x.afterPhoto) === sheet);
  return opts.instructions.includes('Amy likes oranges very much') ? actionScripts(opts.instructions) : READING_SCRIPTS;
};

export const scriptedVoice = (scripts: readonly Script[] = SCRIPTS): VoiceProvider => ({
  id: 'doubao', model: 'fake-seeduplex',
  open: async (opts, on: Partial<VoiceEvents>): Promise<VoiceSession> => {
    const sheet = photoSheet(opts.instructions);
    const pool = sessionScripts(opts, scripts, Boolean(sheet));
    const live: Live = { seg: SEG0, turn: 0, calls: 0 }; // I/O edge: one conversation's state
    let responseEpoch = 0;
    const speak = (text: string) => {
      const epoch = responseEpoch;
      return setTimeout(() => {
        if (epoch !== responseEpoch) return;
        on.audioStarted?.();
        on.audio?.(Buffer.alloc(4800)); on.botText?.(text, true); on.audioDone?.(); on.usage?.(FAKE_USAGE);
      }, 5);
    };
    if (sheet) speak(confirmLine(sheet));
    const onUtterance = (ms: number) => {
      live.script ??= pickScript(pool, ms);
      if (live.script?.stall) { on.userText?.(STALL_LINE, false); return; }
      const t = live.script?.turns[live.turn];
      live.turn += 1;
      if (!t) { speak('嗯嗯，我在听。'); return; }
      const epoch = responseEpoch;
      on.userText?.(t.child, true);
      if (epoch !== responseEpoch) return; // the relay requested controlled speech instead
      if (!t.tool) { speak(t.reply(undefined)); return; }
      live.calls += 1;
      live.waiting = { callId: `fake-call-${live.calls}`, reply: t.reply };
      on.toolCalls?.([{ callId: live.waiting.callId, name: t.tool.name, args: t.tool.args ?? {} }]);
    };
    return {
      sendAudio: (frame) => { const r = hear(live.seg, frame); live.seg = r.seg; if (r.utteranceMs !== undefined) onUtterance(r.utteranceMs); },
      setMuted: () => undefined,
      interrupt: () => { responseEpoch += 1; live.waiting = undefined; },
      say: speak,
      sendRaw: (ev) => {
        const out = toolOutput(ev, live.waiting?.callId);
        if (out === null || !live.waiting) return;
        const { reply } = live.waiting;
        live.waiting = undefined;
        speak(reply(out));
      },
      sessionId: () => 'fake-voice-session',
      close: async () => { responseEpoch += 1; on.closed?.(); },
    };
  },
});

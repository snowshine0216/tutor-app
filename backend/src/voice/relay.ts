// /ws/voice relay: the browser speaks a tiny protocol, the relay owns the voice session.
// Browser → relay: binary = 16 kHz int16 mic audio; JSON = mute | unmute | interrupt | say | close.
//   + toolResult {callId, result}: the page's answer to a tool it runs (check_homework: photo → /api/grade).
//   + sheet {reply}: a photo graded during the chat. It starts a new voice session about that photo (F6, D45).
// Relay → browser: binary = 24 kHz int16 audio; JSON = ready | userText | botText | speechStarted | audioDone | error | closed
//   + tool {name, callId} (a tool started) | toolDone {names} | show {view: sheet | practice | practiceMark, …}
//   + reset (a new photo started a new conversation: clear the captions and panels).
import { initialRelayState, initialTurnState, isLiveGeneration, nextTurn, replaceStaleNoteTools, stoppedDuring, transitionRelay, type RelayEvent, type TurnEvent } from './relay-state';
import { directSpeech } from './direct-speech';
import { timeoutObserver } from './incident-sink';
import { z } from 'zod';
import type { UsageRow } from '../usage/ledger';
import type { VoiceEvents, VoiceLog, VoiceProvider, VoiceSession } from './types';
import { personaFor, type PersonaInput } from './persona';
import { sayUnrecorded, withTranscript } from './transcript';
import { spokenDeep, spokenNumbers } from '@tutor/shared';
import { toolResults, type ToolCall, type ToolSpec } from './seeduplex/events';
import { makeQuiet } from './quiet';
import { toolSpecsFor } from './tools/specs';
import { makeTools, type ToolDeps, type ToolOutput } from './tools/runner';
import { nextFocusFrom } from './relay-focus';

const clientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('focus'), n: z.number().int().positive() }),
  z.object({ type: z.literal('auto'), enabled: z.boolean() }),
  z.object({ type: z.literal('mute') }),
  z.object({ type: z.literal('unmute') }),
  z.object({ type: z.literal('interrupt') }),
  z.object({ type: z.literal('close') }),
  z.object({ type: z.literal('say'), text: z.string().trim().min(1).max(800) }),
  z.object({ type: z.literal('toolResult'), callId: z.string().min(1).max(200), result: z.unknown() }),
  z.object({ type: z.literal('sheet'), reply: z.unknown() }),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

export const parseClientMessage = (text: string): ClientMessage | null => {
  try { const r = clientMessage.safeParse(JSON.parse(text)); return r.success ? r.data : null; } catch { return null; }
};

export type BrowserSocket = { sendJson: (m: object) => void; sendBinary: (b: Buffer) => void; close: () => void };
export type RelayDeps = {
  incidentDir?: string;
  socket: BrowserSocket; provider: VoiceProvider;
  settings: PersonaInput & { voice: string; speed: number };
  record: (r: UsageRow) => void; now: () => Date;
  tools?: Omit<ToolDeps, 'askBrowser' | 'show'>; // server side of the voice tools; without it no tools are declared
  toolTimeoutMs?: number; // how long the page may take to photograph the homework
  log?: VoiceLog; // R71 (D63): the server log; ids and codes only
  initialFocus?: number;
  focus?: (n: number) => void;
  updateInstructions?: (n: number) => string;
  onFinal?: (text: string) => void;
  fallbackDelayMs?: number;
  kit?: ToolKit; // D69: a 拍照读题 session's own tools (check_answer), used when there are no Talk tools
};
export type ToolKit = {
  resolveTurn?: (text: string, focus?: number, lastBotText?: string) =>
    | { kind: 'advance'; nextN: number; speak: string }
    | { kind: 'reply'; speak: string }
    | { kind: 'ignore' }
    | { kind: 'continue' };
  guide?: (text: string, focus?: number) => string | undefined;
  autoAdvance?: (text: string, focus?: number, lastBotText?: string) => { nextN: number; speak: string } | undefined;
  directAnswer?: (text: string, focus?: number) => string | undefined;
  setAutoNext?: (on: boolean) => void;
  setFocus?: (n: number) => void;
  noteBotTurn?: (text: string, focus?: number) => void;
  noteAudioDone?: () => void;
  specs: readonly ToolSpec[];
  run: (calls: readonly ToolCall[]) => Promise<ToolOutput[]>;
};
export type Relay = { onBinary: (b: Buffer) => void; onText: (t: string) => void; onClose: () => Promise<void> };

type Pending = Map<string, (result: unknown) => void>;

const apply = (s: VoiceSession, m: Exclude<ClientMessage, { type: 'sheet' }>, pending: Pending) => {
  switch (m.type) {
    case 'mute': return s.setMuted(true);
    case 'unmute': return s.setMuted(false);
    case 'interrupt': return s.interrupt();
    case 'say': return s.say(spokenNumbers(m.text)); // H2 (R70): the page's English line, numbers spelled
    case 'close': return void s.close();
    case 'toolResult': { const done = pending.get(m.callId); pending.delete(m.callId); return done?.(m.result); }
  }
};

const NOOP: Relay = { onBinary: () => undefined, onText: () => undefined, onClose: async () => undefined };
const TOOL_TIMEOUT_MS = 5 * 60_000;

// Client-side tools: the page answers with toolResult; a timeout or the end of the session answers for it.
// One photo request at a time: a newer check_homework supersedes an older one, which is answered at once.
const browserAsker = (pending: Pending, timeoutMs: number) => (callId: string) => new Promise<unknown>((resolve) => {
  [...pending.entries()].forEach(([id, answer]) => { pending.delete(id); answer({ ok: false, reason: 'superseded' }); });
  const t = setTimeout(() => { pending.delete(callId); resolve({ ok: false, reason: 'timeout' }); }, timeoutMs);
  pending.set(callId, (r) => { clearTimeout(t); resolve(r); });
});

// F6 (D45): the new session's instructions hold the new sheet, so nothing of the previous photo or conversation remains.
export const NEW_PHOTO = '她刚拍了一张新作业。之前的作业和对话都已经结束，只讲这一张。';
const withSheet = (persona: string, voice: object) => `${persona}
${NEW_PHOTO}这张已经批改好了，不用再调用 check_homework（除非她要拍新的）。
下面是这张作业的批改结果（和 check_homework 返回的一样），照里面的 next 做：
${JSON.stringify(spokenDeep(voice))}`; // H2 (R70): English numbers spelled

export const startRelay = async (d: RelayDeps): Promise<Relay> => {
  const { socket, provider } = withTranscript(d);
  let session: VoiceSession | null = null; // null while a new photo's session is opening
  let lifecycle = initialRelayState;
  const observe = timeoutObserver(d.incidentDir, () => d.now().getTime());
  const record = (event: RelayEvent, warned: boolean, stale = false) => {
    try { observe?.(event, warned, stale); }
    catch { d.log?.('voice incident unavailable', {}); }
  };
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const step = (event: RelayEvent) => {
    const next = transitionRelay(lifecycle, event);
    if (!lifecycle.closed && (!('generation' in event) || event.generation === lifecycle.generation)) {
      record(event, next.effects.includes('warnTimeout'));
    }
    lifecycle = next.state;
    for (const effect of next.effects) {
      clearTimeout(deadline);
      deadline = undefined;
      if (effect === 'armDeadline') {
        const generation = lifecycle.generation;
        deadline = setTimeout(() => step({ type: 'timeout', generation }), 8000);
      }
      if (effect === 'warnTimeout') socket.sendJson({ type: 'warning', code: 'response_timeout', message: '喵老师没有回应，请再说一次或重新连接。' });
    }
  };
  let focus = d.initialFocus;
  let turn = initialTurnState;
  const markTurn = (ev: TurnEvent) => { turn = nextTurn(turn, ev); };
  const moveFocus = (n: number) => {
    markTurn({ type: 'focus', n, current: focus });
    focus = n;
    d.focus?.(n);
    if (d.updateInstructions) session?.updateInstructions?.(d.updateInstructions(n));
  };
  let heard = ''; // her last finished sentence (F7)
  let [botBuf, lastBotText] = ['', ''];
  const quiet = makeQuiet(() => turn, () => session?.interrupt());
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  const cancelFallback = () => { if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = undefined; } };
  const pending: Pending = new Map();
  const tools = d.tools && makeTools({
    ...d.tools, askBrowser: browserAsker(pending, d.toolTimeoutMs ?? TOOL_TIMEOUT_MS), show: (m) => { if (!lifecycle.closed) socket.sendJson(m); }, heard: () => heard,
  });
  const persona = personaFor(d.settings);
  const runner: ToolKit | undefined = tools ? { specs: toolSpecsFor({ video: Boolean(d.tools?.video), gradePack: d.tools?.gradePack }), run: tools.run } : d.kit;

  const onToolCalls = (calls: ToolCall[], g: number) => {
    if (!runner || lifecycle.closed) return; // the page has left: no paid tool calls, no new photo wait
    markTurn({ type: 'batch', focus });
    const started = turn;
    calls.forEach((c) => socket.sendJson({ type: 'tool', name: c.name, callId: c.callId }));
    void runner.run(calls).then((raw) => {
      if (!isLiveGeneration(lifecycle, g)) return; // a newer photo replaced this session
      const now = turn; // before this batch's own move to the next question
      const movedN = now.focusSeq === started.focusSeq ? nextFocusFrom(calls, raw) : undefined;
      if (movedN !== undefined) moveFocus(movedN);
      const out = replaceStaleNoteTools(calls, raw, started, now);
      markTurn({ type: 'delivered', calls, out, started });
      quiet.after(g, stoppedDuring(calls, started, now));
      session?.sendRaw(toolResults(out));
      if (now.seq === started.seq) step({ type: 'toolResult', generation: g });
      socket.sendJson({ type: 'toolDone', names: calls.map((c) => c.name), callIds: calls.map((c) => c.callId) });
    }).catch(() => {
      if (isLiveGeneration(lifecycle, g)) socket.sendJson({ type: 'error', message: '这次没有完成，请再试一次。' });
    });
  };

  const speech = directSpeech(() => socket.sendJson({
    type: 'error', message: '朗读没有声音，请检查连接后再试一次。',
  }));

  const speakControlled = (line: string) => {
    if (!session) return;
    const spoken = spokenNumbers(line);
    session.interrupt();
    step({ type: 'cancel' });
    step({ type: 'turn' });
    [botBuf, lastBotText] = ['', spoken];
    socket.sendJson({ type: 'botText', text: spoken, done: true });
    speech.start(() => { if (session) sayUnrecorded(session, spoken); });
  };

  const applyTurnOutcome = (
    text: string,
    outcome: { kind: 'advance'; nextN: number; speak: string } | { kind: 'reply'; speak: string } | { kind: 'ignore' } | { kind: 'continue' },
  ): boolean => {
    cancelFallback();
    heard = text;
    if (outcome.kind === 'ignore') return true;
    if (outcome.kind === 'advance' && session) {
      moveFocus(outcome.nextN);
      socket.sendJson({ type: 'show', view: 'nextQuestion', n: outcome.nextN });
      speakControlled(outcome.speak);
      return true;
    }
    if (outcome.kind === 'reply' && session) {
      speakControlled(outcome.speak);
      return true;
    }
    return false;
  };

  const respond = (text: string) => {
    cancelFallback();
    heard = text;
    const activeKit = tools ? undefined : runner;
    if (activeKit?.resolveTurn) {
      return applyTurnOutcome(text, activeKit.resolveTurn(text, focus, lastBotText));
    }
    d.onFinal?.(text);
    const adv = activeKit?.autoAdvance?.(text, focus, lastBotText);
    if (adv && session) {
      moveFocus(adv.nextN);
      socket.sendJson({ type: 'show', view: 'nextQuestion', n: adv.nextN });
      speakControlled(adv.speak);
      return true;
    }
    const line = (tools ?? runner)?.guide?.(text, focus);
    if (line && session) {
      // Cancel the open-ended answer. Direct speech emits audio without a tutor transcript.
      speakControlled(line);
      return true;
    }
    // Controlled answer judgment runs before free-form replies so an unsolicited hint or omitted tool call never suppresses the verdict.
    const direct = activeKit?.directAnswer?.(text, focus);
    if (direct && session) {
      speakControlled(direct);
      return true;
    }
    return false;
  };

  const listeners = (g: number, sid: () => string | undefined): Partial<VoiceEvents> => {
    // A canceled response can still deliver its queued text and tool calls after direct speech starts.
    let controlled = false;
    const live = () => isLiveGeneration(lifecycle, g);
    const json = (m: object) => { if (live()) socket.sendJson(m); };
    return {
      audioStarted: () => step({ type: 'audioStarted', generation: g }),
      audio: (pcm) => {
        if (!live()) return;
        if (lifecycle.awaitingStart) {
          if (pcm.length) record({ type: 'output', generation: g }, false, true);
          return;
        }
        if (pcm.length) { speech.cancel(); cancelFallback(); step({ type: 'output', generation: g }); }
        socket.sendBinary(pcm);
      },
      userText: (text, final) => {
        if (!live()) return;
        socket.sendJson({ type: 'userText', text, final });
        if (final) {
          const activeKit = tools ? undefined : runner;
          if (activeKit?.resolveTurn) {
            const outcome = activeKit.resolveTurn(text, focus, lastBotText);
            if (outcome.kind === 'ignore') { controlled = true; return; }
            if (text.trim()) { speech.cancel(); step({ type: 'turn' }); }
            controlled = applyTurnOutcome(text, outcome);
            markTurn({ type: 'userText', text, final: true, direct: controlled });
            return;
          }
          if (text.trim()) { speech.cancel(); step({ type: 'turn' }); }
          controlled = respond(text);
          markTurn({ type: 'userText', text, final: true, direct: controlled });
          return;
        }
        // A stray speechStarted without a transcript can be the cancellation echo.
        if (text.trim()) speech.cancel();
      },
      asrFailed: () => json({ type: 'warning', code: 'asr_failed', message: '没有听清你说的话，请靠近麦克风再说一次。' }),
      botText: (text, done) => {
        if (!live() || controlled) return;
        cancelFallback();
        if (done) {
          lastBotText = text || botBuf;
          botBuf = '';
          if (!tools) runner?.noteBotTurn?.(lastBotText, focus);
        }
        else { botBuf += text; lastBotText = botBuf; }
        json({ type: 'botText', text, done });
      },
      speechStarted: () => {
        if (!live()) return;
        cancelFallback();
        if (!tools) runner?.noteAudioDone?.();
        json({ type: 'speechStarted' });
      },
      audioDone: () => {
        if (!live() || lifecycle.awaitingStart) return;
        if (!tools) runner?.noteAudioDone?.();
        json({ type: 'audioDone' });
      },
      toolCalls: (calls) => { if (live() && !controlled) { cancelFallback(); onToolCalls(calls, g); } },
      error: (message) => json({ type: 'error', message }),
      closed: () => { if (live()) { json({ type: 'closed' }); void close(); } },
      log: (event, fields) => d.log?.(event, { sessionId: sid(), ...fields }), // every session, current or not
    };
  };

  const open = async (instructions: string, advance = true) => {
    if (advance) step({ type: 'open' });
    const g = lifecycle.generation;
    let s: VoiceSession | undefined;
    s = await provider.open(
      { instructions, voice: d.settings.voice, speed: d.settings.speed, ...(runner ? { tools: runner.specs } : {}) },
      quiet.wrap(g, listeners(g, () => s?.sessionId())),
    );
    return { session: s, generation: g };
  };

  const answerPending = (reason: string) => {
    [...pending.values()].forEach((answer) => answer({ ok: false, reason }));
    pending.clear();
  };

  const newPhoto = async (reply: unknown) => {
    if (!tools || lifecycle.closed) return;
    speech.cancel();
    cancelFallback();
    socket.sendJson({ type: 'reset' });
    const r = tools.newPhoto(reply);
    if ('error' in r) { socket.sendJson({ type: 'error', message: r.error }); return; }
    answerPending('superseded');
    const old = session;
    session = null;
    // Retire listeners before closing: close() may synchronously emit closed.
    step({ type: 'open' });
    heard = ''; botBuf = ''; lastBotText = '';
    void old?.close();
    const expectedGeneration = lifecycle.generation;
    try {
      const opened = await open(withSheet(persona, r.voice), false);
      const s = opened.session;
      if (!isLiveGeneration(lifecycle, opened.generation)) { void s.close(); return; }
      session = s;
      d.log?.('voice session ready', { sessionId: s.sessionId(), photo: true });
      socket.sendJson({ type: 'ready', sessionId: s.sessionId() });
      s.say(spokenNumbers(r.opener));
    } catch (e) {
      if (!isLiveGeneration(lifecycle, expectedGeneration)) return;
      void close();
      socket.sendJson({ type: 'error', message: (e as Error).message });
      socket.close();
    }
  };

  const close = async () => {
      if (lifecycle.closed) return;
      cancelFallback();
      speech.cancel();
      step({ type: 'close' });
      d.log?.('voice session ended', { sessionId: session?.sessionId() });
      answerPending('closed');
      tools?.flush(); // homework confirmed in this conversation is saved now, as one check
      await session?.close();
  };

  try {
    const opened = await open(persona);
    if (!isLiveGeneration(lifecycle, opened.generation)) { await opened.session.close(); return NOOP; }
    session = opened.session;
  } catch (e) {
    await close();
    socket.sendJson({ type: 'error', message: (e as Error).message });
    socket.close();
    return NOOP;
  }
  d.log?.('voice session ready', { sessionId: session.sessionId(), photo: false });
  socket.sendJson({ type: 'ready', sessionId: session.sessionId() });
  return {
    onBinary: (b) => { if (!lifecycle.closed) session?.sendAudio(b); },
    onText: (t) => {
      if (lifecycle.closed) return;
      const m = parseClientMessage(t);
      if (m?.type === 'auto') {
        if (!tools) runner?.setAutoNext?.(m.enabled);
        socket.sendJson({ type: 'autoAck', enabled: m.enabled });
        return;
      }
      if (m?.type === 'focus') {
        // Ignore a focus echo for the question the server is already on so it never cancels the new question's audio.
        if (m.n === focus) return;
        speech.cancel();
        cancelFallback();
        session?.interrupt();
        step({ type: 'cancel' });
        moveFocus(m.n);
        lastBotText = '';
        botBuf = '';
        if (!tools) runner?.setFocus?.(m.n);
        return;
      }
      if (m && ['interrupt', 'close', 'say'].includes(m.type)) { speech.cancel(); cancelFallback(); }
      if (m?.type === 'close') { void close(); return; }
      if (m?.type === 'interrupt') { markTurn({ type: 'interrupt' }); step({ type: 'cancel' }); }
      if (m?.type === 'say') { markTurn({ type: 'say' }); step({ type: 'turn' }); }
      if (m?.type === 'sheet') void newPhoto(m.reply);
      else if (m && session) apply(session, m, pending);
    },
    onClose: close,
  };
};

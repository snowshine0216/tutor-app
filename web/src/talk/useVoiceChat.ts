// Talk session hook: wires mic → socket → player and keeps the captions. All audio/socket objects live in refs
// (I/O edge); React state holds only what the page shows.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { activityAfter, type Activity } from './activity';
import { openMic, type Mic } from '../audio/mic';
import { makePlayer, type Player } from '../audio/player';
import { captionsReduce, EMPTY, type RelayEvent } from './captions';
import { openVoiceSocket, type RelayMessage, type VoiceSocket } from './connection';
import { shouldSend } from './gate';
import { NO_TOOLS, toolsReduce, type ToolEvent } from './tools';
import { STALL_NOTICE, stalled, type LastHeard } from './watchdog';
import type { ReadingMistake } from '../api';

export type Phase = 'idle' | 'connecting' | 'live';
// last: the last thing the relay sent (R71 watchdog); sheet: the last photo's reply, sent again after a reconnect.
type Io = {
  ctx: AudioContext; player: Player; mic?: Mic; socket?: VoiceSocket; ready?: boolean;
  last: LastHeard; sheet?: object; resend?: boolean;
};
const heard = (type: string): LastHeard => ({ type, at: Date.now() });
const HIDDEN_GRACE_MS = 2 * 60_000;
type Hooks = {
  reading?: string; question?: number; auto?: boolean; order?: readonly number[];
  onPlaying: (on: boolean) => void; onConnecting: (on: boolean) => void;
  onNextQuestion?: (n: number) => void;
  onMistakeSaved?: (m: ReadingMistake) => void;
};

const micError = (e: unknown) =>
  (e as Error)?.name === 'NotAllowedError' ? '需要允许使用麦克风哦（浏览器地址栏可以打开）。' : `麦克风打不开：${(e as Error)?.message ?? e}`;

// Safari AudioSession routing: set play-and-record while mic is active, restore playback when chat stops.
const setAudioSession = (type: 'play-and-record' | 'playback') => {
  try {
    const session = (navigator as unknown as { audioSession?: { type?: string } }).audioSession;
    if (session && typeof session === 'object') session.type = type;
  } catch { /* unsupported browser */ }
};

export const useVoiceChat = (hooks: Hooks, meter: (level: number) => void) => {
  const [activity, setActivity] = useState<Activity>('listening');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [muted, setMutedState] = useState(false);
  const [bargeIn, setBargeIn] = useState(true);
  const [captions, dispatch] = useReducer(captionsReduce, EMPTY);
  const [tools, toolDispatch] = useReducer(toolsReduce, NO_TOOLS);
  const io = useRef<Io | null>(null);
  const gate = useRef({ muted: false, bargeIn: true });
  const hooksRef = useRef(hooks);
  hooksRef.current = hooks;
  const meterRef = useRef(meter);
  meterRef.current = meter;
  gate.current = { muted, bargeIn };

  const stop = useCallback(() => {
    const cur = io.current;
    io.current = null;
    if (!cur) return;
    cur.mic?.stop(); cur.player.flush(); cur.socket?.close(); void cur.ctx.close();
    setAudioSession('playback');
    hooksRef.current.onPlaying(false); hooksRef.current.onConnecting(false); meterRef.current(0);
    setActivity('listening'); setPhase('idle'); setMutedState(false); setNotice(''); toolDispatch({ type: 'ended' });
  }, []);

  // After a reconnect (R71, D62): the photo on screen starts the new conversation, and a muted mic stays muted.
  const resume = (cur: Io) => {
    if (cur.resend && cur.sheet) cur.socket?.send({ type: 'sheet', reply: cur.sheet });
    cur.resend = false;
    if (gate.current.muted) cur.socket?.send({ type: 'mute' });
  };

  const onMessage = useCallback((m: RelayMessage, cur: Io) => {
    cur.last = heard(m.type);
    if (m.type === 'userText' && 'final' in m && m.final && (!('text' in m) || !String(m.text).trim())) setNotice('没有听清你说的话，请再说一次。');
    if (m.type === 'warning' && m.message) setNotice(m.message);
    if (m.type === 'mistakeSaved' && m.saved && typeof m.n === 'number') {
      hooksRef.current.onMistakeSaved?.({
        saved: true, status: m.status, updated: Boolean(m.updated), failCount: m.failCount ?? 1, n: m.n, question: m.question ?? '',
      });
    }
    if (m.type === 'show' && m.view === 'nextQuestion' && typeof m.n === 'number') {
      hooksRef.current.onNextQuestion?.(m.n);
    }
    if (m.type === 'speechStarted' && gate.current.bargeIn) cur.player.flush();
    setActivity(a => activityAfter(a, m));
    if (m.type === 'error') setError(m.message || '语音连接失败，请检查网络和语音设置后重试。');
    if (m.type === 'ready') { cur.ready = true; resume(cur); hooksRef.current.onConnecting(false); setPhase('live'); }
    if (m.type === 'userText' && 'text' in m && m.text) setNotice(''); // R71: "再说一次" stays until she speaks again
    dispatch(m as RelayEvent);
    toolDispatch(m as ToolEvent);
  }, []);

  // Events of a socket that was replaced (R71 reconnect) or of an ended chat are ignored.
  const connect = useCallback((cur: Io) => {
    const mine = () => io.current === cur && cur.socket === socket;
    const socket: VoiceSocket = openVoiceSocket({
      message: (m) => { if (mine()) onMessage(m, cur); },
      audio: (pcm) => { if (mine()) { cur.last = heard('audio'); cur.player.play(pcm); } },
      closed: () => {
        if (!mine()) return;
        setError((prev) => prev || (cur.ready ? '语音连接已断开，请检查网络后重新开始。' : '连不上喵老师，请检查网络后重试。')); // never silently back to idle
        stop();
      },
    }, hooksRef.current.reading, hooksRef.current.question, hooksRef.current.auto, hooksRef.current.order); // a reconnect opens at the question on screen now
    cur.socket = socket;
  }, [onMessage, stop]);

  // R71 (D62): a stalled link is replaced by a new one; the chat, mic and speaker stay.
  const reconnect = useCallback((cur: Io) => {
    const old = cur.socket;
    setNotice(STALL_NOTICE);
    setPhase('connecting');
    cur.player.flush();
    Object.assign(cur, { ready: false, resend: true, last: heard('reconnect') });
    connect(cur);
    old?.close();
  }, [connect]);

  useEffect(() => {
    if (phase !== 'live') return undefined;
    const t = setInterval(() => { const cur = io.current; if (cur?.ready && stalled(cur.last, Date.now())) reconnect(cur); }, 1000);
    return () => clearInterval(t);
  }, [phase, reconnect]);

  // Mic first (the permission prompt must not keep a paid voice session waiting), then the socket.
  const start = useCallback(() => {
    if (io.current) return;
    setError('');
    setAudioSession('play-and-record');
    setPhase('connecting'); hooksRef.current.onConnecting(true);
    const ctx = new AudioContext(); // created inside the tap, so iPad Safari lets it play
    void ctx.resume();
    const cur: Io = { ctx, player: makePlayer(ctx, (on) => { setActivity(on ? 'speaking' : 'listening'); hooksRef.current.onPlaying(on); }), last: heard('start') };
    io.current = cur;
    openMic(ctx, (f) => {
      if (shouldSend({ ...gate.current, playing: cur.player.playing() })) cur.socket?.sendAudio(f);
    }, meter).then((mic) => {
      if (io.current !== cur) { mic.stop(); return; }
      cur.mic = mic;
      connect(cur);
    }).catch((e) => { if (io.current === cur) { setError(micError(e)); stop(); } });
  }, [meter, connect, stop]);

  const setMuted = useCallback((on: boolean) => { setMutedState(on); io.current?.socket?.send({ type: on ? 'mute' : 'unmute' }); }, []);
  // The page's answer to a tool it runs (check_homework): the photo panel closes as soon as she picked a photo.
  const photoTaken = useCallback(() => toolDispatch({ type: 'photoSent' }), []);
  const answerTool = useCallback((callId: string, result: object) => {
    toolDispatch({ type: 'photoSent' });
    io.current?.socket?.send({ type: 'toolResult', callId, result });
  }, []);
  // F6 (D45): a photo graded during the chat starts a new conversation about it (the relay replies with reset).
  const sendSheet = useCallback((reply: object) => {
    toolDispatch({ type: 'photoSent' });
    if (io.current) io.current.sheet = reply; // R71: sent again if the link is replaced
    io.current?.socket?.send({ type: 'sheet', reply });
  }, []);
  // D70: the voice tutor reads this line (下一题 while the chat is live), so the page's speech never talks over it.
  // Send focus synchronously before say so the subsequent React focus echo matches server focus and never cancels the say deadline.
  const say = useCallback((text: string, nextFocus?: number) => {
    setActivity('thinking');
    if (nextFocus !== undefined) io.current?.socket?.send({ type: 'focus', n: nextFocus });
    io.current?.socket?.send({ type: 'say', text });
  }, []);
  const interrupt = useCallback(() => { io.current?.player.flush(); io.current?.socket?.send({ type: 'interrupt' }); }, []);

  useEffect(() => {
    if (phase !== 'live' || !hooks.reading || !hooks.question) return;
    io.current?.socket?.send({ type: 'focus', n: hooks.question });
  }, [phase, hooks.reading, hooks.question]);

  useEffect(() => {
    if (phase !== 'live' || !hooks.reading || hooks.auto === undefined) return;
    io.current?.socket?.send({ type: 'auto', enabled: hooks.auto });
  }, [phase, hooks.reading, hooks.auto]);

  useEffect(() => {
    if (phase !== 'connecting') return;
    const timer = setTimeout(() => { setError('语音连接超时，请检查网络后重试。'); stop(); }, 20_000);
    return () => clearTimeout(timer);
  }, [phase, stop]);

  useEffect(() => {
    if (phase !== 'live' || activity !== 'hearing') return;
    const timer = setTimeout(() => { setNotice('没有听清你说的话，请再说一次。'); setActivity('listening'); }, 12_000);
    return () => clearTimeout(timer);
  }, [phase, activity]);

  useEffect(() => stop, [stop]); // leaving the page ends the session (and its cost)
  // So does a page left hidden (background tab, minimised window). The grace period covers the camera or photo
  // picker, which may hide the page on the iPad while she takes the homework photo.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') timer = setTimeout(stop, HIDDEN_GRACE_MS);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', stop);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', stop);
    };
  }, [stop]);

  return { phase, activity, error, notice, muted, bargeIn, captions, tools, start, stop, setMuted, interrupt, setBargeIn, photoTaken, answerTool, sendSheet, say };
};

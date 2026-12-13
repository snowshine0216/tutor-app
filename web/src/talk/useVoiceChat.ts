// Talk session hook: wires mic → socket → player and keeps the captions. All audio/socket objects live in refs
// (I/O edge); React state holds only what the page shows.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { openMic, type Mic } from '../audio/mic';
import { makePlayer, type Player } from '../audio/player';
import { captionsReduce, EMPTY, type RelayEvent } from './captions';
import { openVoiceSocket, type RelayMessage, type VoiceSocket } from './connection';
import { shouldSend } from './gate';
import { NO_TOOLS, toolsReduce, type ToolEvent } from './tools';

export type Phase = 'idle' | 'connecting' | 'live';
type Io = { ctx: AudioContext; player: Player; mic?: Mic; socket?: VoiceSocket; ready?: boolean };
const HIDDEN_GRACE_MS = 2 * 60_000;
type Hooks = { reading?: string; onPlaying: (on: boolean) => void; onConnecting: (on: boolean) => void };

const micError = (e: unknown) =>
  (e as Error)?.name === 'NotAllowedError' ? '需要允许使用麦克风哦（浏览器地址栏可以打开）。' : `麦克风打不开：${(e as Error)?.message ?? e}`;

export const useVoiceChat = (hooks: Hooks, meter: (level: number) => void) => {
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState('');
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
    hooksRef.current.onPlaying(false); hooksRef.current.onConnecting(false); meterRef.current(0);
    setPhase('idle'); setMutedState(false); toolDispatch({ type: 'ended' });
  }, []);

  const onMessage = useCallback((m: RelayMessage, cur: Io) => {
    if (m.type === 'speechStarted' && gate.current.bargeIn) cur.player.flush();
    if (m.type === 'error') setError(m.message ?? '出错了');
    if (m.type === 'ready') { cur.ready = true; hooksRef.current.onConnecting(false); setPhase('live'); }
    dispatch(m as RelayEvent);
    toolDispatch(m as ToolEvent);
  }, []);

  // Mic first (the permission prompt must not keep a paid voice session waiting), then the socket.
  const start = useCallback(() => {
    if (io.current) return;
    setError('');
    setPhase('connecting'); hooksRef.current.onConnecting(true);
    const ctx = new AudioContext(); // created inside the tap, so iPad Safari lets it play
    void ctx.resume();
    const cur: Io = { ctx, player: makePlayer(ctx, (on) => hooksRef.current.onPlaying(on)) };
    io.current = cur;
    openMic(ctx, (f) => {
      if (shouldSend({ ...gate.current, playing: cur.player.playing() })) cur.socket?.sendAudio(f);
    }, meter).then((mic) => {
      if (io.current !== cur) { mic.stop(); return; }
      cur.mic = mic;
      cur.socket = openVoiceSocket({
        message: (m) => { if (io.current === cur) onMessage(m, cur); },
        audio: (pcm) => { if (io.current === cur) cur.player.play(pcm); },
        closed: () => {
          if (io.current !== cur) return;
          if (!cur.ready) setError((prev) => prev || '连不上喵老师，过一会儿再试试。'); // never silently back to idle
          stop();
        },
      }, hooksRef.current.reading);
    }).catch((e) => { if (io.current === cur) { setError(micError(e)); stop(); } });
  }, [meter, onMessage, stop]);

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
    io.current?.socket?.send({ type: 'sheet', reply });
  }, []);
  const interrupt = useCallback(() => { io.current?.player.flush(); io.current?.socket?.send({ type: 'interrupt' }); }, []);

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

  return { phase, error, muted, bargeIn, captions, tools, start, stop, setMuted, interrupt, setBargeIn, photoTaken, answerTool, sendSheet };
};

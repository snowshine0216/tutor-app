// Pure push-to-talk state machine (T176, T189). Zero I/O, deterministic transitions.
type PttPhase = 'idle' | 'opening' | 'recording' | 'cancelling' | 'transcribing';
export type PttEffect = 'none' | 'openMic' | 'closeMic' | 'sendMic' | 'abortRequest';

export type PttState = {
  phase: PttPhase;
  startY: number;
  recordedAt: number;
  hint: string;
  cancelPending?: boolean;
};

export type PttEvent =
  | { type: 'press'; y: number; now: number }
  | { type: 'micReady'; now: number }
  | { type: 'micFailed'; hint: string }
  | { type: 'move'; y: number }
  | { type: 'release'; now: number }
  | { type: 'autoStop'; now: number }
  | { type: 'transcribed' }
  | { type: 'error'; hint: string }
  | { type: 'abort' };

export const PTT_CANCEL_PX = 50;
export const PTT_MIN_MS = 300;
export const PTT_MAX_MS = 60_000;
const PTT_COUNTDOWN_MS = 10_000;

export const PTT_HINTS = {
  TOO_SHORT: '说话时间太短，按住再说一次。',
  MIC_OPENING: '麦克风刚打开，再按住说一次。',
  MIC_DENIED: '还没有允许用麦克风，请爸爸妈妈打开，也可以先打字。',
  NO_SOUND: '没有录到声音，再按住说一次。',
  NOTHING_HEARD: '没有听清，再按住说一次，或者打字吧。',
  MIC_ERROR: '没有打开麦克风，可以允许麦克风权限或直接打字。',
  SEND_ERROR: '没有听清，再按住说一次，或者打字吧。',
} as const;

export const pttCountdown = (elapsedMs: number): number | null => {
  const left = PTT_MAX_MS - elapsedMs;
  if (left > PTT_COUNTDOWN_MS || left <= 0) return null;
  return Math.ceil(left / 1000);
};

export const initialPttState = (): PttState => ({ phase: 'idle', startY: 0, recordedAt: 0, hint: '' });

export const pttLabel = (state: Pick<PttState, 'phase' | 'cancelPending'> | PttPhase): string => {
  const phase = typeof state === 'string' ? state : state.phase;
  const cancelPending = typeof state === 'string' ? false : Boolean(state.cancelPending);
  if (phase === 'idle') return '按住说话';
  if (phase === 'cancelling' || (phase === 'opening' && cancelPending)) return '松开取消';
  if (phase === 'transcribing') return '正在识别…';
  return '松开发送 · 上滑取消';
};

type Step = { state: PttState; effect: PttEffect };
const stay = (state: PttState): Step => ({ state, effect: 'none' });
const reset = (hint: string, effect: PttEffect): Step => ({ state: { ...initialPttState(), hint }, effect });
const isMicActive = (phase: PttPhase) => phase === 'opening' || phase === 'recording' || phase === 'cancelling';

const onPress = (state: PttState, ev: Extract<PttEvent, { type: 'press' }>): Step =>
  state.phase === 'idle' ? { state: { phase: 'opening', startY: ev.y, recordedAt: ev.now, hint: '' }, effect: 'openMic' } : stay(state);

const onMove = (state: PttState, y: number): Step => {
  if (state.phase === 'opening') return stay({ ...state, cancelPending: state.startY - y >= PTT_CANCEL_PX });
  if (state.phase !== 'recording' && state.phase !== 'cancelling') return stay(state);
  const phase: PttPhase = state.startY - y >= PTT_CANCEL_PX ? 'cancelling' : 'recording';
  return stay({ ...state, phase });
};

const onRelease = (state: PttState, now: number): Step => {
  const heldMs = now - state.recordedAt;
  if (state.phase === 'opening') {
    const hint = state.cancelPending ? '' : heldMs < PTT_MIN_MS ? PTT_HINTS.TOO_SHORT : PTT_HINTS.MIC_OPENING;
    return reset(hint, 'none');
  }
  if (state.phase === 'cancelling') return reset('', 'closeMic');
  if (state.phase !== 'recording') return stay(state);
  if (heldMs < PTT_MIN_MS) return reset(PTT_HINTS.TOO_SHORT, 'closeMic');
  return { state: { ...state, phase: 'transcribing', hint: '' }, effect: 'sendMic' };
};

const onAutoStop = (state: PttState): Step => {
  if (state.phase === 'cancelling') return reset('', 'closeMic');
  if (state.phase === 'opening') return reset(state.cancelPending ? '' : PTT_HINTS.MIC_OPENING, 'closeMic');
  if (state.phase === 'recording') return { state: { ...state, phase: 'transcribing', hint: '' }, effect: 'sendMic' };
  return stay(state);
};

const onAbort = (state: PttState): Step => {
  if (isMicActive(state.phase)) return reset('', 'closeMic');
  if (state.phase === 'transcribing') return reset('', 'abortRequest');
  return stay(state);
};

export const reducePtt = (state: PttState, ev: PttEvent): Step => {
  switch (ev.type) {
    case 'press': return onPress(state, ev);
    case 'micReady': return state.phase === 'opening' ? stay({ ...state, phase: state.cancelPending ? 'cancelling' : 'recording', cancelPending: false }) : stay(state);
    case 'micFailed': return isMicActive(state.phase) ? reset(ev.hint, 'closeMic') : stay(state);
    case 'move': return onMove(state, ev.y);
    case 'release': return onRelease(state, ev.now);
    case 'autoStop': return onAutoStop(state);
    case 'transcribed': return state.phase === 'transcribing' ? reset('', 'none') : stay(state);
    case 'error': return state.phase === 'transcribing' ? reset(ev.hint, 'none') : stay(state);
    case 'abort': return onAbort(state);
  }
};

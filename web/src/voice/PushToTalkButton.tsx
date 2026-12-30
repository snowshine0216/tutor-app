// Reusable WeChat-style press-and-hold voice button (T176). Ready for Check Talk, Reading FollowUp, T151 & M5.
import type { KeyboardEvent, PointerEvent } from 'react';
import { pttLabel } from './ptt-state';
import { usePushToTalk, type PushToTalkOptions } from './usePushToTalk';
import './ptt.css';

const capture = (e: PointerEvent<HTMLButtonElement>) => {
  try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic event */ }
};

const pttHandlers = (phase: string, blocked: boolean, dispatch: ReturnType<typeof usePushToTalk>['dispatch']) => ({
  onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
    if (blocked || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); capture(e);
    dispatch({ type: 'press', y: e.clientY, now: Date.now() });
  },
  onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
    if (phase === 'opening' || phase === 'recording' || phase === 'cancelling') dispatch({ type: 'move', y: e.clientY });
  },
  onPointerUp: () => dispatch({ type: 'release', now: Date.now() }),
  onPointerCancel: () => dispatch({ type: 'abort' }),
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter') || blocked) return;
    e.preventDefault();
    dispatch(phase === 'idle' ? { type: 'press', y: 0, now: Date.now() } : { type: 'release', now: Date.now() });
  },
});

export const PushToTalkButton = (props: PushToTalkOptions) => {
  const { view, dispatch } = usePushToTalk(props);
  const { phase, hint } = view;
  const blocked = Boolean(props.disabled) || phase === 'transcribing';
  const pressed = phase === 'opening' || phase === 'recording' || phase === 'cancelling';
  return <div className="ptt-wrap">
    <button type="button" className={`btn pri ptt-btn ptt-${phase}`} disabled={blocked}
      aria-pressed={pressed} aria-busy={phase === 'transcribing'} {...pttHandlers(phase, blocked, dispatch)}>
      {pttLabel(view)}
    </button>
    {hint && <p className="note ptt-hint" role="status" aria-live="polite">{hint}</p>}
  </div>;
};

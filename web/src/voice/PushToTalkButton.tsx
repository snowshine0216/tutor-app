// Reusable WeChat-style press-and-hold voice button (T176). Ready for Check Talk, T151 & M5.
import { useEffect, useRef, type KeyboardEvent, type MutableRefObject, type PointerEvent } from 'react';
import { pttLabel } from './ptt-state';
import { usePushToTalk, type PushToTalkOptions } from './usePushToTalk';
import './ptt.css';

const capture = (e: PointerEvent<HTMLButtonElement>) => {
  try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic event */ }
};

const isActive = (phase: string) => phase === 'opening' || phase === 'recording' || phase === 'cancelling';

type Dispatch = ReturnType<typeof usePushToTalk>['dispatch'];

const releaseOwned = (pid: number, owner: MutableRefObject<number | null>, run: () => void) => {
  if (owner.current !== pid) return;
  owner.current = null;
  run();
};

export const pttHandlers = (phase: string, blocked: boolean, dispatch: Dispatch, owner: MutableRefObject<number | null>) => ({
  onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
    if (blocked || isActive(phase) || owner.current !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); capture(e);
    owner.current = e.pointerId ?? 0;
    dispatch({ type: 'press', y: e.clientY, now: Date.now() });
  },
  onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
    if (owner.current === (e.pointerId ?? 0)) dispatch({ type: 'move', y: e.clientY });
  },
  onPointerUp: (e: PointerEvent<HTMLButtonElement>) => releaseOwned(e.pointerId ?? 0, owner, () => dispatch({ type: 'release', now: Date.now() })),
  onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => releaseOwned(e.pointerId ?? 0, owner, () => dispatch({ type: 'abort' })),
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter') || blocked || owner.current !== null) return;
    e.preventDefault();
    dispatch(phase === 'idle' ? { type: 'press', y: 0, now: Date.now() } : { type: 'release', now: Date.now() });
  },
});

export const PushToTalkButton = (props: PushToTalkOptions) => {
  const { view, dispatch } = usePushToTalk(props);
  const owner = useRef<number | null>(null);
  const { phase, hint } = view;
  const blocked = Boolean(props.disabled) || phase === 'transcribing';
  const pressed = isActive(phase);
  useEffect(() => { if (!pressed) owner.current = null; }, [pressed]);
  return <div className="ptt-wrap">
    <button type="button" className={`btn pri ptt-btn ptt-${phase}`} disabled={blocked}
      aria-pressed={pressed} aria-busy={phase === 'transcribing'} {...pttHandlers(phase, blocked, dispatch, owner)}>
      {pttLabel(view)}
    </button>
    {hint && <p className="note ptt-hint" role="status" aria-live="polite">{hint}</p>}
  </div>;
};

// A 听讲解-style button (D33): shows loading / playing and ignores taps until its line is done, so one tap = one
// paid read-aloud. While another line is loading every listen button waits too.
import type { ReadState } from '../voice/reader';

export type Speech = { key: string; state: ReadState };
export type ListenState = 'idle' | 'loading' | 'playing' | 'blocked';

// pending = the text to read is still being written (e.g. the explanation call has not answered yet).
export const listenState = (speech: Speech, key: string, pending = false): ListenState => {
  if (pending) return 'loading';
  if (speech.key === key && speech.state !== 'idle') return speech.state;
  return speech.state === 'loading' ? 'blocked' : 'idle';
};

type Props = { state: ListenState; label: string; loading: string; playing: string; onClick: () => void; primary?: boolean };

export const ListenButton = ({ state, label, loading, playing, onClick, primary }: Props) => (
  <button className={primary ? 'btn sm pri' : 'btn sm'} disabled={state !== 'idle'} aria-busy={state === 'loading' || state === 'blocked'} onClick={onClick}>
    {(state === 'loading' || state === 'blocked') && <span className="spinner" aria-hidden="true" />}
    {state === 'blocked' ? '请稍等…' : state === 'loading' ? loading : state === 'playing' ? playing : label}
  </button>
);

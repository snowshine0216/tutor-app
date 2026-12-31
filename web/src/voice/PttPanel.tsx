// WeChat-style floating hold-to-talk overlay panel (T189): waves, cancel hint, last-10s countdown.
import { pttCountdown, pttLabel, type PttState } from './ptt-state';

const BAR_WEIGHTS = [0.45, 0.72, 0.95, 1, 0.9, 0.68, 0.42];

export const waveHeights = (level: number): number[] => {
  const amp = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  return BAR_WEIGHTS.map((w) => Math.round(8 + amp * 30 * w));
};

type Props = {
  state: PttState;
  level: number;
  elapsedMs: number;
};

export const PttPanel = ({ state, level, elapsedMs }: Props) => {
  const cancelling = state.phase === 'cancelling' || (state.phase === 'opening' && Boolean(state.cancelPending));
  const left = pttCountdown(elapsedMs);
  const bars = waveHeights(level);
  return <div className={`ptt-panel${cancelling ? ' is-cancel' : ''}`} role="status" aria-live="polite">
    <div className="ptt-waves" aria-hidden="true">
      {bars.map((h, i) => <i key={i} style={{ height: `${h}px` }} />)}
    </div>
    {left !== null && <p className="ptt-countdown">还能说 {left} 秒</p>}
    <p className="ptt-panel-label">{pttLabel(state)}</p>
  </div>;
};

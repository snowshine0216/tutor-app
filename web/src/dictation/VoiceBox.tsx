import { useId } from 'react';
import { NOTICE_TEXT } from './api';
import { diffChars } from './diff';
import { sameTarget, type DictationSnapshot, type DictationTarget, type InsertResult } from './store';
import './dictation.css';

type Actions = {
  start: (target: DictationTarget) => void;
  stop: () => void;
  edit: (text: string) => void;
  toggleVersion: () => void;
  again: () => void;
  drop: () => void;
  applyInsert: (fn: (target: DictationTarget, text: string) => InsertResult) => void;
};

type Props = {
  target: DictationTarget;
  state: DictationSnapshot;
  actions: Actions;
  insert: (target: DictationTarget, text: string) => InsertResult;
  primary?: boolean;
};

const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

const DiffText = ({ heard, fixed }: { heard: string; fixed: string }) => (
  <p className="voice-diff">
    {diffChars(heard, fixed).map((seg, idx) =>
      seg.changed ? <mark key={idx}>{seg.text}</mark> : <span key={idx}>{seg.text}</span>,
    )}
  </p>
);

const ListeningPanel = ({ state, stop }: { state: DictationSnapshot; stop: () => void }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>🔴 正在听……慢慢说</strong>
      <div className="voice-actions">
        <span className="voice-time">{formatTime(state.elapsedSec)}</span>
        <button type="button" className="today-button voice-rec-btn" onClick={stop}>说完了</button>
      </div>
    </div>
  </div>
);

const WaitingPanel = ({ autoStopped }: { autoStopped: boolean }) => (
  <div className="voice-box" role="status">
    <strong>正在写成文字，再检查听错的字……</strong>
    {autoStopped && <p className="voice-notice">{NOTICE_TEXT.autoStopped}</p>}
  </div>
);

const ResultButtons = ({ isDiary, state, actions, insert }: Omit<Props, 'primary' | 'target'> & { isDiary: boolean }) => (
  <div className="voice-actions">
    <button type="button" className="today-button today-primary" onClick={() => actions.applyInsert(insert)}>
      {isDiary ? '放进日记' : '放进备注'}
    </button>
    {state.corrected && <button type="button" className="today-button" onClick={actions.toggleVersion}>
      {state.version === 'fixed' ? '用原来听到的' : '用改好的'}
    </button>}
    <button type="button" className="today-button" onClick={actions.again}>重说</button>
    <button type="button" className="today-button" onClick={actions.drop}>不要了</button>
  </div>
);

const ResultPanel = ({ target, state, actions, insert }: Omit<Props, 'primary'>) => {
  const boxId = useId();
  const showDiff = state.corrected && state.version === 'fixed';
  return <div className="voice-box">
    {state.autoStopped && <p className="voice-notice" role="status">{NOTICE_TEXT.autoStopped}</p>}
    {state.corrected && <div>
      <div className="today-field-label">{showDiff ? '改好的字用黄色标出来了' : '原来听到的'}</div>
      {showDiff ? <DiffText heard={state.heard} fixed={state.fixed} /> : <p className="voice-diff">{state.heard}</p>}
    </div>}
    <div>
      <label className="today-field-label" htmlFor={boxId}>可以自己再改</label>
      <textarea id={boxId} className="voice-input" rows={3} value={state.text}
        onChange={(e) => actions.edit(e.currentTarget.value)} />
    </div>
    {state.notice && <p className="voice-error" role="alert">{state.notice}</p>}
    <ResultButtons isDiary={target.kind === 'diary'} state={state} actions={actions} insert={insert} />
  </div>;
};

const ErrorPanel = ({ state, again }: { state: DictationSnapshot; again: () => void }) => (
  <div className="voice-box" role="alert">
    {state.autoStopped && <p className="voice-notice">{NOTICE_TEXT.autoStopped}</p>}
    <p className="voice-error">{state.error}</p>
    <div className="voice-actions">
      <button type="button" className="today-button" onClick={again}>再说一次</button>
    </div>
  </div>
);

export const VoiceBox = ({ target, state, actions, insert, primary = false }: Props) => {
  const mine = sameTarget(state.target, target);
  const busyOther = !mine && (state.phase === 'listening' || state.phase === 'waiting');
  const label = target.kind === 'diary' ? '🎤 说日记' : '🎤 用说的';
  const showTrigger = !mine || state.phase === 'idle';
  return <div>
    {showTrigger && <button type="button" className={`today-button${primary ? ' today-primary' : ''}`}
      disabled={busyOther} onClick={() => actions.start(target)}>{label}</button>}
    {mine && state.phase === 'listening' && <ListeningPanel state={state} stop={actions.stop} />}
    {mine && state.phase === 'waiting' && <WaitingPanel autoStopped={state.autoStopped} />}
    {mine && state.phase === 'result' && <ResultPanel target={target} state={state} actions={actions} insert={insert} />}
    {mine && state.phase === 'error' && <ErrorPanel state={state} again={actions.again} />}
  </div>;
};

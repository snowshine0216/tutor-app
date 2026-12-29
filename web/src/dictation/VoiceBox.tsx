import { useId, useState } from 'react';
import { NOTICE_TEXT } from './api';
import { diffChars } from './diff';
import { copyVoiceText } from './insert';
import { sameTarget, type DictationSnapshot, type DictationTarget, type InsertResult } from './store';
import './dictation.css';

type Actions = {
  start: (target: DictationTarget) => void;
  stop: () => void;
  edit: (text: string) => void;
  toggleVersion: () => void;
  again: () => void;
  drop: () => void;
  cancelSwitch?: () => void;
  applyInsert: (fn: (target: DictationTarget, text: string) => InsertResult | Promise<InsertResult>) => void;
};

type Props = {
  target: DictationTarget;
  state: DictationSnapshot;
  actions: Actions;
  insert: (target: DictationTarget, text: string) => InsertResult | Promise<InsertResult>;
  primary?: boolean;
  recentlyInserted?: boolean;
  onGoTo?: (target: DictationTarget) => void;
};

export const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

const DiffText = ({ heard, fixed }: { heard: string; fixed: string }) => (
  <p className="voice-diff">
    {diffChars(heard, fixed).map((seg, idx) =>
      seg.changed ? <mark key={idx}>{seg.text}</mark> : <span key={idx}>{seg.text}</span>,
    )}
  </p>
);

const OpeningPanel = ({ stop }: { stop: () => void }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>{NOTICE_TEXT.openingMic}</strong>
      <button type="button" className="today-button" onClick={stop}>取消</button>
    </div>
  </div>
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

const MissingResultPanel = ({ text, drop }: { text: string; drop: () => void }) => {
  const [copyMsg, setCopyMsg] = useState('');
  const onCopy = () => void copyVoiceText(text).then((ok) => setCopyMsg(ok ? NOTICE_TEXT.copied : NOTICE_TEXT.copyManual));
  return <div className="voice-box" role="alert">
    <p className="voice-error">{NOTICE_TEXT.missingTask}</p>
    <p className="voice-diff">{text}</p>
    {copyMsg && <p className="voice-notice" role="status">{copyMsg}</p>}
    <div className="voice-actions">
      <button type="button" className="today-button" onClick={onCopy}>复制</button>
      <button type="button" className="today-button" onClick={drop}>不要了</button>
    </div>
  </div>;
};

const ResultButtons = ({ isDiary, state, actions, insert }: Omit<Props, 'primary' | 'target' | 'recentlyInserted' | 'onGoTo'> & { isDiary: boolean }) => (
  <div className="voice-actions">
    <button type="button" className="today-button today-primary" disabled={state.inserting}
      onClick={() => actions.applyInsert(insert)}>
      {isDiary ? '放进日记' : '放进备注'}
    </button>
    {state.corrected && <button type="button" className="today-button" disabled={state.inserting}
      onClick={actions.toggleVersion}>
      {state.version === 'fixed' ? '用原来听到的' : '用改好的'}
    </button>}
    <button type="button" className="today-button" disabled={state.inserting} onClick={actions.again}>重说</button>
    <button type="button" className="today-button" onClick={actions.drop}>不要了</button>
  </div>
);

const DiffBlock = ({ state }: { state: DictationSnapshot }) => {
  const showDiff = state.corrected && state.version === 'fixed';
  if (!state.corrected) return null;
  return <div>
    <div className="today-field-label">{showDiff ? '改好的字用黄色标出来了' : '原来听到的'}</div>
    {showDiff ? <DiffText heard={state.heard} fixed={state.fixed} /> : <p className="voice-diff">{state.heard}</p>}
  </div>;
};

const ResultPanel = ({ target, state, actions, insert }: Omit<Props, 'primary' | 'recentlyInserted' | 'onGoTo'>) => {
  const boxId = useId();
  if (state.missingTask) return <MissingResultPanel text={state.text} drop={actions.drop} />;
  return <div className="voice-box">
    {state.autoStopped && <p className="voice-notice" role="status">{NOTICE_TEXT.autoStopped}</p>}
    <DiffBlock state={state} />
    <div>
      <label className="today-field-label" htmlFor={boxId}>可以自己再改</label>
      <textarea id={boxId} className="voice-input" rows={3} value={state.text}
        disabled={state.inserting} onChange={(e) => actions.edit(e.currentTarget.value)} />
    </div>
    {state.inserting && <p className="voice-notice" role="status">{NOTICE_TEXT.inserting}</p>}
    {state.notice && <p className="voice-error" role="alert">{state.notice}</p>}
    <ResultButtons isDiary={target.kind === 'diary'} state={state} actions={actions} insert={insert} />
  </div>;
};

const SwitchPrompt = ({ state, actions, onGoTo }: Pick<Props, 'state' | 'actions' | 'onGoTo'>) => {
  const goTo = () => { actions.cancelSwitch?.(); if (state.target) onGoTo?.(state.target); };
  return <div className="voice-box" role="alert">
    <p className="voice-notice">{NOTICE_TEXT.switchPrompt}</p>
    <div className="voice-actions">
      <button type="button" className="today-button today-primary" onClick={goTo}>去放好</button>
      <button type="button" className="today-button" onClick={actions.drop}>不要了</button>
    </div>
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

export const VoiceBox = ({ target, state, actions, insert, primary = false, recentlyInserted = false, onGoTo }: Props) => {
  const mine = sameTarget(state.target, target);
  const busyOther = !mine && (state.phase === 'opening' || state.phase === 'listening' || state.phase === 'waiting' || Boolean(state.inserting));
  const askSwitch = !mine && state.phase === 'result' && sameTarget(state.pendingSwitch ?? null, target);
  const label = target.kind === 'diary' ? '🎤 说日记' : '🎤 用说的';
  const showTrigger = (!mine || state.phase === 'idle') && !recentlyInserted;
  return <div>
    {recentlyInserted && <span className="voice-notice" role="status">{target.kind === 'diary' ? '已放进日记' : '已放进备注'}</span>}
    {showTrigger && <button type="button" className={`today-button${primary ? ' today-primary' : ''}`}
      disabled={busyOther} onClick={() => actions.start(target)}>{label}</button>}
    {askSwitch && <SwitchPrompt state={state} actions={actions} onGoTo={onGoTo} />}
    {mine && state.phase === 'opening' && <OpeningPanel stop={actions.stop} />}
    {mine && state.phase === 'listening' && <ListeningPanel state={state} stop={actions.stop} />}
    {mine && state.phase === 'waiting' && <WaitingPanel autoStopped={state.autoStopped} />}
    {mine && state.phase === 'result' && <ResultPanel target={target} state={state} actions={actions} insert={insert} />}
    {mine && state.phase === 'error' && <ErrorPanel state={state} again={actions.again} />}
  </div>;
};

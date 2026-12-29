import { useEffect, useId, useRef, useState } from 'react';
import { NOTICE_TEXT } from './api';
import { diffChars, type DiffSegment } from './diff';
import { copyVoiceText } from './insert';
import { sameTarget, type DictationSnapshot, type DictationTarget, type InsertResult } from './store';
import { useVoiceFocus, type VoiceFocusRefs } from './voice-focus';
import './dictation.css';

type Actions = {
  start: (target: DictationTarget) => void;
  stop: () => void;
  leaveIfTarget?: (target: DictationTarget) => void;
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
  disabled?: boolean;
  recentlyInserted?: boolean;
  onGoTo?: (target: DictationTarget) => void;
};

export const formatTime = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

const DiffText = ({ segments }: { segments: readonly DiffSegment[] }) => (
  <p className="voice-diff">
    {segments.map((seg, idx) => seg.changed ? <mark key={idx}>{seg.text}</mark> : <span key={idx}>{seg.text}</span>)}
  </p>
);

const OpeningPanel = ({ stop, btnRef }: { stop: () => void; btnRef: React.RefObject<HTMLButtonElement | null> }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>{NOTICE_TEXT.openingMic}</strong>
      <button ref={btnRef} type="button" className="today-button" onClick={stop}>取消</button>
    </div>
  </div>
);

const ListeningPanel = ({ state, stop, btnRef }: { state: DictationSnapshot; stop: () => void; btnRef: React.RefObject<HTMLButtonElement | null> }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>🔴 正在听……慢慢说</strong>
      <div className="voice-actions">
        <span className="voice-time">{formatTime(state.elapsedSec)}</span>
        <button ref={btnRef} type="button" className="today-button voice-rec-btn" onClick={stop}>说完了</button>
      </div>
    </div>
  </div>
);

const WaitingPanel = ({ autoStopped, boxRef }: { autoStopped: boolean; boxRef: React.RefObject<HTMLDivElement | null> }) => (
  <div ref={boxRef} tabIndex={-1} className="voice-box" role="status">
    <strong>正在写成文字，再检查听错的字……</strong>
    {autoStopped && <p className="voice-notice">{NOTICE_TEXT.autoStopped}</p>}
  </div>
);

const MissingResultPanel = ({ text, drop, copyRef }: { text: string; drop: () => void; copyRef: React.RefObject<HTMLButtonElement | null> }) => {
  const [copyMsg, setCopyMsg] = useState('');
  const onCopy = () => void copyVoiceText(text).then((ok) => setCopyMsg(ok ? NOTICE_TEXT.copied : NOTICE_TEXT.copyManual));
  return <div className="voice-box" role="alert">
    <p className="voice-error">{NOTICE_TEXT.missingTask}</p>
    <p className="voice-diff">{text}</p>
    {copyMsg && <p className="voice-notice" role="status">{copyMsg}</p>}
    <div className="voice-actions">
      <button ref={copyRef} type="button" className="today-button" onClick={onCopy}>复制</button>
      <button type="button" className="today-button" onClick={drop}>不要了</button>
    </div>
  </div>;
};

const ResultButtons = ({ isDiary, state, actions, insert }: Omit<Props, 'primary' | 'target' | 'disabled' | 'recentlyInserted' | 'onGoTo'> & { isDiary: boolean }) => (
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
  const segments = showDiff ? diffChars(state.heard, state.fixed) : [];
  const label = !showDiff ? '原来听到的' : segments.some((s) => s.changed) ? '改好的字用黄色标出来了' : '去掉了重复的字。';
  return <div>
    <div className="today-field-label">{label}</div>
    {showDiff ? <DiffText segments={segments} /> : <p className="voice-diff">{state.heard}</p>}
  </div>;
};

const ResultPanel = ({ target, state, actions, insert, refs }: Omit<Props, 'primary' | 'disabled' | 'recentlyInserted' | 'onGoTo'> & { refs: VoiceFocusRefs }) => {
  const boxId = useId();
  if (state.missingTask) return <MissingResultPanel text={state.text} drop={actions.drop} copyRef={refs.copy} />;
  return <div className="voice-box">
    {state.autoStopped && <p className="voice-notice" role="status">{NOTICE_TEXT.autoStopped}</p>}
    <DiffBlock state={state} />
    <div>
      <label className="today-field-label" htmlFor={boxId}>可以自己再改</label>
      <textarea ref={refs.edit} id={boxId} className="voice-input" rows={3} value={state.text}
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

const ErrorPanel = ({ state, again, btnRef }: { state: DictationSnapshot; again: () => void; btnRef: React.RefObject<HTMLButtonElement | null> }) => (
  <div className="voice-box" role="alert">
    {state.autoStopped && <p className="voice-notice">{NOTICE_TEXT.autoStopped}</p>}
    <p className="voice-error">{state.error}</p>
    <div className="voice-actions">
      <button ref={btnRef} type="button" className="today-button" onClick={again}>再说一次</button>
    </div>
  </div>
);

const useStopOnUnmount = (target: DictationTarget, leaveIfTarget?: (t: DictationTarget) => void) => {
  const ref = useRef({ fn: leaveIfTarget, target });
  ref.current = { fn: leaveIfTarget, target };
  const key = `${target.kind}:${target.day}:${target.kind === 'note' ? target.taskId : ''}`;
  useEffect(() => () => { ref.current.fn?.(ref.current.target); }, [key]);
};

const ActiveVoiceBody = ({ mine, target, state, actions, insert, refs }: {
  mine: boolean; target: DictationTarget; state: DictationSnapshot; actions: Actions;
  insert: Props['insert']; refs: VoiceFocusRefs;
}) => {
  if (!mine) return null;
  if (state.phase === 'opening') return <OpeningPanel stop={actions.stop} btnRef={refs.cancel} />;
  if (state.phase === 'listening') return <ListeningPanel state={state} stop={actions.stop} btnRef={refs.stop} />;
  if (state.phase === 'waiting') return <WaitingPanel autoStopped={state.autoStopped} boxRef={refs.waiting} />;
  if (state.phase === 'result') return <ResultPanel target={target} state={state} actions={actions} insert={insert} refs={refs} />;
  if (state.phase === 'error') return <ErrorPanel state={state} again={actions.again} btnRef={refs.again} />;
  return null;
};

export const VoiceBox = ({ target, state, actions, insert, primary = false, disabled = false, recentlyInserted = false, onGoTo }: Props) => {
  const mine = sameTarget(state.target, target);
  const refs = useVoiceFocus(mine, state.phase, Boolean(state.missingTask), recentlyInserted);
  useStopOnUnmount(target, actions.leaveIfTarget);
  const busyOther = !mine && (state.phase === 'opening' || state.phase === 'listening' || state.phase === 'waiting' || Boolean(state.inserting));
  const askSwitch = !mine && state.phase === 'result' && sameTarget(state.pendingSwitch ?? null, target);
  const label = target.kind === 'diary' ? '🎤 说日记' : '🎤 用说的';
  const showTrigger = (!mine || state.phase === 'idle') && !recentlyInserted;
  return <div ref={refs.root}>
    {recentlyInserted && <span className="voice-notice" role="status">{target.kind === 'diary' ? '已放进日记' : '已放进备注'}</span>}
    {showTrigger && <button ref={refs.trigger} type="button" className={`today-button${primary ? ' today-primary' : ''}`}
      disabled={busyOther || disabled} onClick={() => actions.start(target)}>{label}</button>}
    {askSwitch && <SwitchPrompt state={state} actions={actions} onGoTo={onGoTo} />}
    <ActiveVoiceBody mine={mine} target={target} state={state} actions={actions} insert={insert} refs={refs} />
  </div>;
};

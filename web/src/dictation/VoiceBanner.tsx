import { useState } from 'react';
import { shortDayLabel } from '../diary/logic';
import { NOTICE_TEXT } from './api';
import { copyVoiceText } from './insert';
import type { DictationSnapshot, DictationTarget } from './store-types';
import { formatTime } from './VoiceBox';
import './dictation.css';

type Props = {
  state: DictationSnapshot;
  visible: boolean;
  onStop: () => void;
  onDrop: () => void;
  onGoTo: (target: DictationTarget) => void;
};

const targetLabel = (target: DictationTarget) =>
  `${shortDayLabel(target.day)}${target.kind === 'diary' ? '的日记' : '的备注'}`;

const MissingBanner = ({ text, onDrop }: { text: string; onDrop: () => void }) => {
  const [copyMsg, setCopyMsg] = useState('');
  const onCopy = () => void copyVoiceText(text).then((ok) => setCopyMsg(ok ? NOTICE_TEXT.copied : NOTICE_TEXT.copyManual));
  return <div className="voice-box" role="alert">
    <p className="voice-error">{NOTICE_TEXT.missingTask}</p>
    <p className="voice-diff">{text}</p>
    {copyMsg && <p className="voice-notice" role="status">{copyMsg}</p>}
    <div className="voice-actions">
      <button type="button" className="today-button" onClick={onCopy}>复制</button>
      <button type="button" className="today-button" onClick={onDrop}>不要了</button>
    </div>
  </div>;
};

const OpeningBanner = ({ onStop }: { onStop: () => void }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>{NOTICE_TEXT.openingMic}</strong>
      <button type="button" className="today-button" onClick={onStop}>取消</button>
    </div>
  </div>
);

const ListeningBanner = ({ target, elapsedSec, onStop }: { target: DictationTarget; elapsedSec: number; onStop: () => void }) => (
  <div className="voice-box" role="status">
    <div className="today-heading">
      <strong>🔴 正在听……慢慢说（{targetLabel(target)}）</strong>
      <div className="voice-actions">
        <span className="voice-time">{formatTime(elapsedSec)}</span>
        <button type="button" className="today-button voice-rec-btn" onClick={onStop}>说完了</button>
      </div>
    </div>
  </div>
);

const ResultBanner = ({ state, onDrop, onGoTo }: Pick<Props, 'state' | 'onDrop' | 'onGoTo'>) => {
  if (state.missingTask) return <MissingBanner text={state.text} onDrop={onDrop} />;
  return <div className="voice-box" role="status">
    <p className="voice-notice">{targetLabel(state.target!)}：上一段话还没放好。</p>
    <div className="voice-actions">
      <button type="button" className="today-button today-primary" onClick={() => onGoTo(state.target!)}>去放好</button>
      <button type="button" className="today-button" onClick={onDrop}>不要了</button>
    </div>
  </div>;
};

export const VoiceBanner = ({ state, visible, onStop, onDrop, onGoTo }: Props) => {
  if (visible || state.phase === 'idle' || !state.target) return null;
  if (state.phase === 'opening') return <OpeningBanner onStop={onStop} />;
  if (state.phase === 'listening') return <ListeningBanner target={state.target} elapsedSec={state.elapsedSec} onStop={onStop} />;
  if (state.phase === 'waiting') {
    return <div className="voice-box" role="status">
      <strong>正在写成文字，再检查听错的字……（{targetLabel(state.target)}）</strong>
    </div>;
  }
  if (state.phase === 'result') return <ResultBanner state={state} onDrop={onDrop} onGoTo={onGoTo} />;
  return <div className="voice-box" role="alert">
    <p className="voice-error">{targetLabel(state.target)}：{state.error}</p>
    <div className="voice-actions">
      <button type="button" className="today-button" onClick={onDrop}>知道了</button>
    </div>
  </div>;
};

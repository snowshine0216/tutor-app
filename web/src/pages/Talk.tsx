// 聊一聊: real-time voice chat with the tutor (Doubao Seeduplex through /ws/voice).
import { useCallback, useEffect, useRef } from 'react';
import { useTutor } from '../tutor';
import { readAloud } from '../voice/playback';
import { useVoiceChat } from '../talk/useVoiceChat';
import { toolStatus } from '../talk/tools';
import { PhotoAsk, PracticeView, SheetView } from '../talk/ToolPanels';

// Measured live: a plain exchange ≈ ¥0.08 (T18); with a checked sheet in the conversation ≈ ¥0.20 (T20).
const perTurn = (withSheet: boolean) => (withSheet ? 0.2 : 0.08);

export const Talk = () => {
  const tutor = useTutor();
  const meterEl = useRef<HTMLSpanElement>(null);
  const meter = useCallback((l: number) => {
    if (meterEl.current) meterEl.current.style.width = `${Math.min(100, Math.round(l * 400))}%`;
  }, []);
  const { talk, think } = tutor;
  const chat = useVoiceChat({ onPlaying: talk, onConnecting: think }, meter);
  const live = chat.phase === 'live';

  const start = () => {
    readAloud('', 'zh', 'browser', () => undefined, () => undefined); // stop any read-aloud line first
    chat.start();
  };

  const lastTutor = [...chat.captions.lines].reverse().find((l) => l.who === 'tutor')?.text;
  const { say } = tutor;
  useEffect(() => { if (lastTutor) say(lastTutor); }, [lastTutor, say]);

  return (
    <section className="card talk">
      <h2>聊一聊</h2>
      <p className="note">
        {chat.phase === 'idle' && `点“开始聊天”，就可以和${tutor.tutorName}说话啦。`}
        {chat.phase === 'connecting' && '正在打开麦克风，叫醒老师…'}
        {live && (chat.muted ? '麦克风关着，老师听不到哦。' : '说吧，老师在听！')}
      </p>
      <div className="row talk-ctl">
        {chat.phase === 'idle'
          ? <button className="btn pri" onClick={start}>🎙️ 开始聊天</button>
          : <button className="btn" onClick={chat.stop}>结束</button>}
        <button className="btn" disabled={!live} aria-pressed={chat.muted} onClick={() => chat.setMuted(!chat.muted)}>
          {chat.muted ? '打开麦克风' : '静音'}
        </button>
        <button className="btn" disabled={!live} onClick={chat.interrupt}>老师停一下</button>
        <span className="meter" aria-hidden="true"><span ref={meterEl} /></span>
      </div>
      <label className="talk-opt">
        <input type="checkbox" checked={chat.bargeIn} onChange={(e) => chat.setBargeIn(e.target.checked)} /> 老师说话时也可以打断
      </label>
      {chat.error && <p className="bad" role="alert">{chat.error}</p>}
      {toolStatus(chat.tools) && <div className="status" role="status">{toolStatus(chat.tools)}</div>}
      {chat.tools.photo && live && <PhotoAsk callId={chat.tools.photo.callId} taken={chat.photoTaken} answer={chat.answerTool} />}
      {chat.tools.sheet && <SheetView sheet={chat.tools.sheet} />}
      {chat.tools.practice && <PracticeView practice={chat.tools.practice} />}
      <ol className="captions" aria-live="polite">
        {chat.captions.lines.map((l, i) => (
          <li key={i} className={`cap ${l.who}${l.open ? ' open' : ''}`}>
            <b>{l.who === 'tutor' ? tutor.tutorName : tutor.childName || '我'}</b> {l.text}
          </li>
        ))}
      </ol>
      {chat.captions.turns > 0 && (
        <p className="note">本次 {chat.captions.turns} 轮 · 约 ¥{(chat.captions.turns * perTurn(Boolean(chat.tools.sheet))).toFixed(2)}</p>
      )}
    </section>
  );
};

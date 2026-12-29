import { useRef, useState } from 'react';
import { FOLLOWUP_OFF_MESSAGE, extractMeaningWord, extractPronounceWord, type Turn } from '@tutor/shared';
import { askReading, ApiError, type ReadingFigure } from '../api';
import type { ReadVoice } from './useReadAlong';
import { VoiceBar } from './VoiceBar';
import { useTutor } from '../tutor';
import { Remember } from './Remember';
import { ReadButton } from './ReadButton';

export const followupError = (e: unknown) => {
  if (e instanceof ApiError && e.body?.code === 'followup_off') return FOLLOWUP_OFF_MESSAGE;
  if (e instanceof ApiError && e.status === 404) return '请用原照片重新识别，再问一次。';
  return '连接服务器失败，问题没有发送成功。请检查网络后重试。';
};

const SaveWord = ({ text }: { text: string }) => {
  const word = extractMeaningWord(text) ?? extractPronounceWord(text);
  return word ? <Remember entry={{ subject: 'english', topic: word, note: '', state: 'unknown' }} /> : null;
};

// D70: the voice chat belongs to ReadAlong, so 下一题 can hand the next question to the voice tutor.
export const FollowUp = ({ id, n, order, chat, onNext, auto, figure, figureWait = '' }: {
  id: string; n?: number; order?: readonly number[]; chat: ReadVoice['chat']; onNext?: (n: number) => void; auto?: boolean;
  figure?: ReadingFigure; figureWait?: string; // figure.attach: this question's staged crop ref; a non-empty figureWait holds the save back
}) => {
  const tutor = useTutor();
  const [question, type] = useState('');
  const [history, append] = useState<Turn[]>([]);
  const [busy, wait] = useState(false);
  const [typed, setTyped] = useState<{ message: string; voiceStarts: number }>();
  const submitting = useRef(false);
  const ask = async () => {
    if (submitting.current || !question.trim() || figureWait) return;
    submitting.current = true;
    wait(true); setTyped({ message: '', voiceStarts: chat.voiceStarts });
    try {
      const { reply, nextN } = await askReading(id, question, n, order, figure, auto);
      if (nextN !== undefined) onNext?.(nextN);
      if (reply) append(h => [...h.slice(-5), { question, reply }]);
      type('');
    } catch (e) {
      setTyped({ message: followupError(e), voiceStarts: chat.voiceStarts });
    } finally { submitting.current = false; wait(false); }
  };
  const start = () => {
    tutor.stopSpeech();
    chat.start();
  };
  const message = typed?.voiceStarts === chat.voiceStarts ? typed.message : chat.error;
  return <section className="follow-up">
    <h3>读题追问</h3>
    {message && <p className="alert-banner alert-error" role="alert">{message}</p>}
    <div aria-live="polite">
      {history.map(({ question, reply }, i) => <div key={i}>
        <p><b>我</b>　{question}</p>
        <p><b>{tutor.tutorName}</b>　{reply} <ReadButton text={reply}>听一听</ReadButton></p>
        <SaveWord key={question} text={question} />
      </div>)}
      {chat.captions.lines.map((l, i) => <div key={i}><b>{l.who === 'child' ? '我' : tutor.tutorName}</b>　{l.text}
        {l.who === 'child' && !l.open && <SaveWord key={l.text} text={l.text} />}</div>)}
    </div>
    {figureWait && <p className="note figure-wait" role="status">{figureWait}</p>}
    {chat.phase === 'idle' ? <form className="row" onSubmit={e => { e.preventDefault(); void ask(); }}>
      <input value={question} disabled={busy} maxLength={300} aria-label="继续提问" placeholder="还有哪里不明白？" onChange={e => type(e.target.value)} />
      <button className="btn" aria-busy={busy} disabled={busy || !question.trim() || Boolean(figureWait)}>{busy && <span className="spinner" aria-hidden="true" />}{busy ? '正在处理，请稍等…' : '提问'}</button>
      <button className="btn pri voice-cta" type="button" disabled={busy || Boolean(figureWait)} onClick={start}>语音追问</button>
    </form> : <div className="voice-active-box">
      <button className="btn pri voice-cta" type="button" disabled aria-disabled="true">语音追问</button>
      <VoiceBar chat={chat} />
    </div>}
  </section>;
};

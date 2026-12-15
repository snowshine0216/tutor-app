import { useState } from 'react';
import type { Turn } from '@tutor/shared';
import { askReading, ApiError } from '../api';
import { useVoiceChat } from '../talk/useVoiceChat';
import { useTutor } from '../tutor';
import { Remember } from './Remember';
import { readAloud } from '../voice/playback';

const wordIn = (text: string) => text.match(/([a-zA-Z][a-zA-Z'-]{1,48})\s*(?:是?什么意|的意思|怎么读|怎么念)/)?.[1]
  ?? text.match(/what does ([a-z'-]+) mean/i)?.[1];

const SaveWord = ({ text }: { text: string }) => {
  const word = wordIn(text);
  return word ? <Remember entry={{ subject: 'english', topic: word, note: '', state: 'unknown' }} /> : null;
};

export const FollowUp = ({ id, n }: { id: string; n?: number }) => {
  const tutor = useTutor();
  const chat = useVoiceChat({ onPlaying: tutor.talk, onConnecting: tutor.think, reading: id }, () => {});
  const [question, type] = useState('');
  const [history, append] = useState<Turn[]>([]);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const ask = async () => {
    wait(true); fail('');
    try {
      const { reply } = await askReading(id, question, n);
      append(h => [...h.slice(-5), { question, reply }]);
      type('');
    } catch (e) {
      fail(e instanceof ApiError && e.status === 404 ? '请用原照片重新识别，再问一次。' : '这次没听懂，再问一次吧。');
    } finally { wait(false); }
  };
  const start = () => {
    readAloud('', 'zh', 'browser', () => {}, () => {});
    chat.start();
  };
  return <section className="follow-up">
    <h3>轮到你啦</h3>
    <div aria-live="polite">
      {history.map(({ question, reply }, i) => <div key={i}>
        <p><b>我</b>　{question}</p>
        <p><b>{tutor.tutorName}</b>　{reply} <button className="btn sm" onClick={() => tutor.say(reply, { speak: true, lang: 'zh' })}>听一听</button></p>
        <SaveWord key={question} text={question} />
      </div>)}
      {chat.captions.lines.map((l, i) => <div key={i}><b>{l.who === 'child' ? '我' : tutor.tutorName}</b>　{l.text}
        {l.who === 'child' && !l.open && <SaveWord key={l.text} text={l.text} />}</div>)}
    </div>
    {chat.phase === 'idle' ? <form className="row" onSubmit={e => { e.preventDefault(); void ask(); }}>
      <input value={question} disabled={busy} maxLength={300} aria-label="继续提问" placeholder="还有哪里不明白？" onChange={e => type(e.target.value)} />
      <button className="btn pri" disabled={busy || !question.trim()}>{busy ? '想一想…' : '提问'}</button>
      <button className="btn" type="button" disabled={busy} onClick={start}>语音追问</button>
    </form> : <div className="row">
      <span role="status">{chat.phase === 'live' ? '我在听，你说吧。' : '正在打开麦克风…'}</span>
      <button className="btn sm" onClick={chat.interrupt}>老师停一下</button>
      <button className="btn sm" onClick={chat.stop}>结束语音</button>
    </div>}
    {(error || chat.error) && <p className="bad" role="alert">{error || chat.error}</p>}
  </section>;
};

// The 语音追问 status row: listening or connecting, the R71 watchdog notice (D70), and the stop buttons.
import type { Phase } from '../talk/useVoiceChat';

type Chat = { phase: Phase; notice: string; interrupt: () => void; stop: () => void };

export const VoiceBar = ({ chat }: { chat: Chat }) => <>
  <div className="row">
    <span role="status">{chat.phase === 'live' ? '我在听，你说吧。' : '正在打开麦克风…'}</span>
    <button className="btn sm" onClick={chat.interrupt}>老师停一下</button>
    <button className="btn sm" onClick={chat.stop}>结束语音</button>
  </div>
  {chat.notice && <p className="note" role="status">{chat.notice}</p>}
</>;

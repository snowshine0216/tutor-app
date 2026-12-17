// The 语音追问 status row: listening or connecting, the evident R71/ASR warning notice (D70), and the stop buttons.
import { activityLabel, type Activity } from '../talk/activity';
import type { Phase } from '../talk/useVoiceChat';

type Chat = { phase: Phase; activity?: Activity; notice: string; interrupt: () => void; stop: () => void };

export const VoiceBar = ({ chat }: { chat: Chat }) => <>
  <div className="row voice-bar-row">
    <span role="status">{chat.phase === 'live' ? activityLabel(chat.activity ?? 'listening') : '正在打开麦克风…'}</span>
    <button className="btn sm" disabled={chat.phase !== 'live'} onClick={chat.interrupt}>老师停一下</button>
    <button className="btn sm" onClick={chat.stop}>结束语音</button>
  </div>
  {chat.notice && <p className="alert-banner alert-warn" role="status">{chat.notice}</p>}
</>;

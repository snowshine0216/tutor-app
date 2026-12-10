import { useState } from 'react';
import { ApiError, replayTrace, traceImageUrl, type TraceDetail } from '../api';
import { fmtCost, fmtSec } from '../lab/view';
import { prettyReply, purposeLabel, tokensText, traceTime } from './view';

const Params = ({ t, fx }: { t: TraceDetail; fx: number }) => (
  <dl className="trace-params">
    <dt>时间</dt><dd>{traceTime(t.ts)}</dd>
    <dt>模型</dt><dd>{t.provider} · {t.model}</dd>
    <dt>思考强度</dt><dd>{t.effort || '—'}</dd>
    <dt>tokens</dt><dd>{tokensText(t)}</dd>
    <dt>用时</dt><dd>{t.latencyMs ? fmtSec(t.latencyMs) : '—'}</dd>
    <dt>费用</dt><dd>{fmtCost(t.cost, t.currency, fx)}</dd>
    {t.ref && <><dt>关联</dt><dd><code>{t.ref}</code></dd></>}
    {t.error && <><dt>错误</dt><dd className="bad-text">{t.error}</dd></>}
  </dl>
);

type Replay = { state: 'idle' | 'confirm' | 'running' } | { state: 'done'; text: string; model: string } | { state: 'error'; text: string };

const ReplayBox = ({ t, onDone }: { t: TraceDetail; onDone: () => void }) => {
  const [r, setR] = useState<Replay>({ state: 'idle' });
  const run = async () => {
    setR({ state: 'running' });
    try { const out = await replayTrace(t.id); setR({ state: 'done', text: out.reply, model: out.model }); onDone(); }
    catch (e) { setR({ state: 'error', text: e instanceof ApiError ? e.message : '重放失败' }); }
  };
  if (!t.hasPrompt) return <p className="note">提示词已清除，不能重放。</p>;
  return (
    <div className="replay">
      {r.state === 'confirm'
        ? <div className="row"><span>会用同样的提示词{t.images.length ? '和照片' : ''}再调用一次 {t.model}，会产生费用。</span>
          <button className="btn sm pri" onClick={run}>确定重放</button><button className="btn sm" onClick={() => setR({ state: 'idle' })}>取消</button></div>
        : <button className="btn sm" disabled={r.state === 'running'} onClick={() => setR({ state: 'confirm' })}>{r.state === 'running' ? '重放中…' : '↻ 重放这次调用'}</button>}
      {r.state === 'done' && <><h3>重放结果（{r.model}）</h3><pre className="trace-pre">{prettyReply(r.text)}</pre></>}
      {r.state === 'error' && <p className="bad-text">{r.text}</p>}
    </div>
  );
};

export const TraceDetailView = ({ t, fx, onReplayed }: { t: TraceDetail; fx: number; onReplayed: () => void }) => (
  <article className="trace-detail">
    <h3>{purposeLabel(t.purpose)} · #{t.id}</h3>
    <Params t={t} fx={fx} />
    {t.images.length > 0 && (
      <div className="trace-photos">
        {t.images.map((n) => <a key={n} href={traceImageUrl(n)} target="_blank" rel="noreferrer"><img src={traceImageUrl(n)} alt="发给模型的照片" /></a>)}
      </div>
    )}
    <details open={!t.reply}><summary>提示词（{t.prompt.length} 字）</summary><pre className="trace-pre">{t.prompt || '（没有记录：可能已清除，或是这个功能上线前的调用）'}</pre></details>
    <details open><summary>模型回复</summary><pre className="trace-pre">{t.reply ? prettyReply(t.reply) : t.ok ? '（没有记录）' : '（调用失败，没有回复）'}</pre></details>
    <ReplayBox key={t.id} t={t} onDone={onReplayed} />
  </article>
);

import { useCallback, useEffect, useState } from 'react';
import { clearTraces, getSettings, getTrace, getTraces, type TraceDetail, type TraceRow } from '../api';
import { TraceList } from '../trace/List';
import { TraceDetailView } from '../trace/Detail';

// 调用记录: every model call, with prompt, photo, raw reply, tokens, time and cost. Stays on this Mac.
export const Trace = () => {
  const [rows, setRows] = useState<TraceRow[]>([]);
  const [more, setMore] = useState(false);
  const [fx, setFx] = useState(7.1);
  const [picked, setPicked] = useState<TraceDetail | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const r = await getTraces();
    setRows(r.rows); setMore(r.rows.length === 50);
  }, []);
  useEffect(() => {
    void load().catch(() => setStatus('读不到调用记录，后端开着吗？'));
    void getSettings().then((s) => setFx(s.settings.fxRate)).catch(() => undefined);
  }, [load]);

  const loadMore = async () => {
    const r = await getTraces(rows[rows.length - 1]?.id);
    setRows((xs) => [...xs, ...r.rows]); setMore(r.rows.length === 50);
  };
  const pick = async (id: number) => setPicked(await getTrace(id));
  const clear = async () => {
    const r = await clearTraces();
    setConfirmClear(false); setPicked(null); setStatus(`已清除 ${r.calls} 次调用的提示词和回复、${r.photos} 张照片（费用记录保留）。`);
    await load();
  };

  return (
    <section className="card trace">
      <div className="head">
        <h2>调用记录</h2>
        {confirmClear
          ? <div className="row"><span>清除所有提示词、回复和照片？费用记录会保留。</span>
            <button className="btn sm pri" onClick={clear}>确定清除</button><button className="btn sm" onClick={() => setConfirmClear(false)}>取消</button></div>
          : <button className="btn sm" onClick={() => setConfirmClear(true)}>清除记录</button>}
      </div>
      <p className="note">每次调用模型的提示词、照片和原始回复，只存在这台电脑上（backend/data），不会上传。</p>
      {status && <div className="status" role="status">{status}</div>}
      <div className="trace-split">
        <div>
          {rows.length ? <TraceList rows={rows} fx={fx} selected={picked?.id ?? null} onPick={pick} /> : <p className="note">还没有调用记录。</p>}
          {more && <button className="btn sm" onClick={loadMore}>更早的记录</button>}
        </div>
        {picked ? <TraceDetailView t={picked} fx={fx} onReplayed={load} /> : rows.length > 0 && <p className="note">点一行看详情。</p>}
      </div>
    </section>
  );
};

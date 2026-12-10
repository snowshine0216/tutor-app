import { useEffect, useState } from 'react';
import { clearTraces, getSettings, getTrace, type TraceDetail } from '../api';
import { TraceList } from '../trace/List';
import { TraceDetailView } from '../trace/Detail';
import { Filters, Pager } from '../list/ListControls';
import { pageOf } from '../list/query';
import { useCalls } from '../list/useCalls';

// 调用记录: every model call, with prompt, photo, raw reply, tokens, time and cost. Stays on this Mac.
export const Trace = () => {
  const calls = useCalls();
  const rows = calls.data.rows;
  const [fx, setFx] = useState(7.1);
  const [picked, setPicked] = useState<TraceDetail | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => { void getSettings().then((s) => setFx(s.settings.fxRate)).catch(() => undefined); }, []);
  const pick = async (id: number) => setPicked(await getTrace(id));
  const clear = async () => {
    const r = await clearTraces();
    setConfirmClear(false); setPicked(null); setStatus(`已清除 ${r.calls} 次调用的提示词和回复、${r.photos} 张照片（费用记录保留）。`);
    calls.reload();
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
      {(status || calls.error) && <div className="status" role="status">{status || calls.error}</div>}
      <Filters fields={calls.fields} query={calls.query} onChange={calls.change} onClear={calls.clear} />
      <div className="trace-split">
        <div>
          {rows.length ? <TraceList rows={rows} fx={fx} selected={picked?.id ?? null} onPick={pick} /> : <p className="note">没有符合条件的调用记录。</p>}
          <Pager page={pageOf(calls.query)} size={calls.data.size} total={calls.data.total} onPage={calls.page} />
        </div>
        {picked ? <TraceDetailView t={picked} fx={fx} onReplayed={calls.reload} /> : rows.length > 0 && <p className="note">点一行看详情。</p>}
      </div>
    </section>
  );
};

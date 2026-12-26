import { useEffect, useState } from 'react';
import { clearTraces, getSettings, getTrace, type TraceDetail } from '../api';
import { TraceList } from '../trace/List';
import { TraceDetailView } from '../trace/Detail';
import { TraceStatusBanner, useTraceStatus } from '../trace/StatusBar';
import { CLEAR_QUESTION, clearResultText } from '../trace/view';
import { Filters, Pager } from '../list/ListControls';
import { pageOf } from '../list/query';
import { useCalls } from '../list/useCalls';

// 调用记录: every model call, with prompt, photo, raw reply, voice turns, tokens, time and cost.
export const Trace = () => {
  const calls = useCalls();
  const rows = calls.data.rows;
  const exportState = useTraceStatus();
  const [fx, setFx] = useState(7.1);
  const [picked, setPicked] = useState<TraceDetail | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [cleared, setCleared] = useState<{ calls: number; photos: number } | null>(null);
  useEffect(() => { void getSettings().then((s) => setFx(s.settings.fxRate)).catch(() => undefined); }, []);
  const clear = async () => {
    exportState.beginClear(); const r = await clearTraces();
    setConfirmClear(false); setPicked(null); setCleared(r);
    await exportState.refresh(); calls.reload();
  };
  const notice = cleared ? clearResultText(cleared, exportState.status, exportState.confirmed) : calls.error;
  return (
    <section className="card trace">
      <div className="head">
        <h2>调用记录</h2>
        {confirmClear
          ? <div className="row"><span>{CLEAR_QUESTION}</span>
            <button className="btn sm pri" onClick={clear}>确定清除</button><button className="btn sm" onClick={() => setConfirmClear(false)}>取消</button></div>
          : <button className="btn sm" onClick={() => setConfirmClear(true)}>清除记录</button>}
      </div>
      <p className="note">这里保存模型调用的文字和照片链接；未开启 Phoenix 追踪时不会外传，开启后只发送到自建的 Phoenix。每晚服务器备份最多保留 14 天；加密的异地备份中，文字最多保留 90 天，照片最多保留 35 天。学习情况里的配图另外保存，不会到期，也会进入每周的异地备份。异地备份要先在服务器上设置好才会运行。</p>
      <TraceStatusBanner status={exportState.status} />
      {notice && <div className="status" role="status">{notice}</div>}
      <Filters fields={calls.fields} query={calls.query} onChange={calls.change} onClear={calls.clear} />
      <div className="trace-split">
        <div>
          {rows.length ? <TraceList rows={rows} fx={fx} selected={picked?.id ?? null} onPick={async (id) => setPicked(await getTrace(id))} /> : <p className="note">没有符合条件的调用记录。</p>}
          <Pager page={pageOf(calls.query)} size={calls.data.size} total={calls.data.total} onPage={calls.page} />
        </div>
        {picked ? <TraceDetailView t={picked} fx={fx} onReplayed={calls.reload} /> : rows.length > 0 && <p className="note">点一行看详情。</p>}
      </div>
    </section>
  );
};

import { useEffect, useState } from 'react';
import { getOffsiteStatus } from '../api';
import { dateLabel, offsiteWarnings, type OffsiteLoadState } from './offsite-view';

export const OffsiteView = ({ state }: { state: OffsiteLoadState }) => {
  if (state.kind === 'loading') return <section><h3>异地备份</h3><p className="note">加载中…</p></section>;
  if (state.kind === 'error') return <section><h3>异地备份</h3><p className="bad">读不到备份状态</p></section>;
  if (state.kind === 'unset') return <section><h3>异地备份</h3><p className="note">未设置</p></section>;
  const warnings = offsiteWarnings(state.status.warning);
  return (
    <section>
      <h3>异地备份</h3>
      <div className="row">
        <span>数据库：{dateLabel(state.status.database)}</span>
        <span>照片：{dateLabel(state.status.photos)}</span>
      </div>
      {warnings.map((msg) => <p key={msg} className="bad">{msg}</p>)}
    </section>
  );
};

export const OffsiteSection = () => {
  const [state, setState] = useState<OffsiteLoadState>({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    getOffsiteStatus()
      .then((status) => { if (active) setState(status.setUp ? { kind: 'loaded', status } : { kind: 'unset' }); })
      .catch(() => { if (active) setState({ kind: 'error' }); });
    return () => { active = false; };
  }, []);
  return <OffsiteView state={state} />;
};

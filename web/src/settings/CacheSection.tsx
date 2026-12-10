import { useEffect, useState } from 'react';
import { clearCache, getCacheStats, type CacheStats } from '../api';

// Grading cache: the same photo (same model + thinking) is answered from the last result, free and instant.
export const CacheSection = ({ enabled, onToggle }: { enabled: boolean; onToggle: (on: boolean) => void }) => {
  const [stats, setStats] = useState<CacheStats | null>(null);
  const [msg, setMsg] = useState('');
  const load = () => getCacheStats().then(setStats).catch(() => setStats(null));
  useEffect(() => { void load(); }, []);

  const clear = async () => {
    if (!window.confirm('清除所有缓存的批改结果？之后相同的照片会重新调用模型。')) return;
    try { const r = await clearCache(); setMsg(`已清除 ${r.removed} 条`); }
    catch { setMsg('清除失败'); }
    void load();
  };

  return (
    <>
      <h3>缓存</h3>
      <label className="check-row">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        批改缓存：同一张照片（同一模型和思考强度）直接用上次的结果，不再花钱、不用等
      </label>
      <p className="note">识别测试和练习题不用缓存（测试要每次都真跑，练习要每次出新题）。计算器每次都会重新复核。</p>
      <div className="row">
        <span>{stats ? `已缓存 ${stats.entries} 张，命中 ${stats.hits} 次（${(stats.bytes / 1024).toFixed(1)} KB）` : '—'}</span>
        <button className="btn sm" disabled={!stats?.entries} onClick={clear}>清除缓存</button>
        <span aria-live="polite">{msg}</span>
      </div>
    </>
  );
};

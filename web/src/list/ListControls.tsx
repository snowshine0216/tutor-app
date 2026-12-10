// Filter bar + pager shared by 学习情况, 费用 and 调用记录 (D34).
import { pageCount, type Query } from './query';

export type Field =
  | { key: string; label: string; type: 'date' }
  | { key: string; label: string; type: 'select'; options: ReadonlyArray<readonly [value: string, label: string]>; all?: string };

type FilterProps = { fields: readonly Field[]; query: Query; onChange: (key: string, value: string) => void; onClear: () => void };

export const Filters = ({ fields, query, onChange, onClear }: FilterProps) => (
  <div className="filters" role="group" aria-label="筛选">
    {fields.map((f) => (
      <label key={f.key}>
        <span>{f.label}</span>
        {f.type === 'date'
          ? <input type="date" value={query[f.key] ?? ''} onChange={(e) => onChange(f.key, e.target.value)} />
          : (
            <select value={query[f.key] ?? ''} onChange={(e) => onChange(f.key, e.target.value)}>
              <option value="">{f.all ?? '全部'}</option>
              {f.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          )}
      </label>
    ))}
    <button className="btn sm" onClick={onClear}>清除筛选</button>
  </div>
);

export const Pager = ({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) => {
  const pages = pageCount(total, size);
  return (
    <nav className="pager" aria-label="翻页">
      <button className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>上一页</button>
      <span>第 {Math.min(page, pages)} / {pages} 页 · 共 {total} 条</span>
      <button className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>下一页</button>
    </nav>
  );
};

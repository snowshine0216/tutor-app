import type { ReactNode } from 'react';
import type { Task } from './api';
import type { Load } from './store';
import { doneCount, goneMessage } from './view';

type Props = {
  isToday: boolean; load: Load; tasks: Task[]; retry: () => void; gone?: boolean; banner?: ReactNode; controls?: ReactNode; children?: ReactNode; hideEmpty?: boolean;
};

export const TaskSection = ({ isToday, load, tasks, retry, gone, banner, controls, children, hideEmpty }: Props) => (
  <section className="today-panel" aria-label="任务">
    <div className="today-heading"><h2>{isToday ? '今天的任务' : '这天的任务'}{' '}
      {load === 'ready' && <span className="today-count">{doneCount(tasks)}/{tasks.length}</span>}
    </h2>{controls}</div>
    {banner}
    {gone && <p className="today-save-status" role="status">{goneMessage}</p>}
    {load === 'loading' && <p role="status">正在加载…</p>}
    {load === 'failed' && <div className="today-row">
      <p role="status">没有加载出来。</p>
      <button type="button" className="today-button" onClick={retry}>再试一次</button>
    </div>}
    {load === 'ready' && !tasks.length && !hideEmpty && <p className="today-summary">这天没有任务。</p>}
    {children}
  </section>
);

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { TaskSection } from './api';
import { addTaskButtonId } from './parent-review';
import { validateSectionNameClient } from './SectionManager';
import type { SectionMutationResult } from './store-layout';
import type { ParentTasks } from './useParentTasks';

type Mode = 'none' | 'rename' | 'delete';
type Props = {
  kind: 'todo' | 'custom' | 'done';
  section?: TaskSection;
  title: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  parent?: ParentTasks;
  day?: string;
  isDropTarget?: boolean;
  emptyLabel?: string;
  onAdd?: () => void;
  onRename?: (id: string, name: string) => Promise<SectionMutationResult>;
  onDelete?: (id: string) => Promise<SectionMutationResult>;
  keptOpen?: ReactNode;
  children?: ReactNode;
};

const useRenameState = (section: TaskSection, onRename: (id: string, name: string) => Promise<SectionMutationResult>, onDone: () => void) => {
  const [name, setName] = useState(section.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const invalid = validateSectionNameClient(name);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(undefined);
    const res = await onRename(section.id, name.trim());
    setBusy(false);
    if (res.ok) onDone(); else setError(res.message);
  };
  return { name, busy, error, submit, change: (v: string) => { setName(v); setError(undefined); } };
};

const SectionRenameForm = ({ section, onRename, onDone }: {
  section: TaskSection;
  onRename: (id: string, name: string) => Promise<SectionMutationResult>;
  onDone: () => void;
}) => {
  const f = useRenameState(section, onRename, onDone);
  return <form className="today-section-form" aria-label={`重命名分区：${section.name}`} onSubmit={(e) => void f.submit(e)}>
    <input type="text" className="today-section-input" aria-label="分区名称" maxLength={30}
      value={f.name} disabled={f.busy} onChange={(e) => f.change(e.target.value)} />
    <div className="today-row">
      <button type="submit" className="today-button today-primary" disabled={f.busy}>保存</button>
      <button type="button" className="today-button" disabled={f.busy} onClick={onDone}>取消</button>
    </div>
    {f.error && <p className="today-parent-error" role="alert">{f.error}</p>}
  </form>;
};

const SectionDeleteConfirm = ({ section, onDelete, onDone }: {
  section: TaskSection;
  onDelete: (id: string) => Promise<SectionMutationResult>;
  onDone: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const confirm = async () => {
    setBusy(true); setError(undefined);
    const res = await onDelete(section.id);
    setBusy(false);
    if (res.ok) onDone(); else setError(res.message);
  };
  return <div className="today-delete today-section-confirm" role="group" aria-label={`删除分区：${section.name}`}>
    <p>删除分区「{section.name}」？里面的任务会回到待完成，记录不会丢失。</p>
    <div className="today-row">
      <button type="button" className="today-button today-primary" disabled={busy} onClick={() => void confirm()}>确定删除</button>
      <button type="button" className="today-button" disabled={busy} onClick={onDone}>取消</button>
    </div>
    {error && <p className="today-parent-error" role="alert">{error}</p>}
  </div>;
};

const HeaderActions = ({ kind, section, parent, day, onAdd, onMode }: Pick<Props, 'kind' | 'section' | 'parent' | 'day' | 'onAdd'> & {
  onMode: (mode: Mode) => void;
}) => {
  if (!parent?.enabled || !day || kind === 'done') return null;
  if (kind === 'todo') {
    return <button type="button" className="today-button today-primary" id={addTaskButtonId}
      disabled={parent.busy} onClick={onAdd}>＋ 添加任务</button>;
  }
  if (!section) return null;
  return <div className="today-section-actions">
    <button type="button" className="today-button today-primary" aria-label={`在「${section.name}」添加任务`}
      disabled={parent.busy} onClick={onAdd}>＋ 添加任务</button>
    <button type="button" className="today-button" aria-label={`重命名分区：${section.name}`}
      disabled={parent.busy} onClick={() => onMode('rename')}>重命名</button>
    <button type="button" className="today-button" aria-label={`删除分区：${section.name}`}
      disabled={parent.busy} onClick={() => onMode('delete')}>删除</button>
  </div>;
};

const sectionClass = (kind: Props['kind'], isDropTarget?: boolean) => [
  'today-section',
  kind === 'done' ? 'today-section-done' : '',
  isDropTarget ? 'today-section-drop-active' : '',
].filter(Boolean).join(' ');

const SectionHeader = (props: Props & { onMode: (mode: Mode) => void }) => (
  <div className="today-section-head">
    <button type="button" className="today-section-toggle" aria-expanded={!props.collapsed} onClick={props.onToggle}>
      <span className="today-section-chevron" aria-hidden="true">{props.collapsed ? '▸' : '▾'}</span>
      <span className="today-section-title">{props.title}</span>
      <span className="today-section-count">({props.count})</span>
    </button>
    <HeaderActions {...props} />
  </div>
);

export const SectionGroup = (props: Props) => {
  const { kind, section, title, count, collapsed, isDropTarget, emptyLabel, parent, onRename, onDelete, keptOpen, children } = props;
  const [mode, setMode] = useState<Mode>('none');
  const editing = Boolean(parent?.enabled);
  useEffect(() => { if (!editing) setMode('none'); }, [editing]);
  const dropAttr = kind === 'done' ? undefined : (section?.id ?? 'default');
  return <section className={sectionClass(kind, isDropTarget)} data-section-drop={dropAttr} aria-label={title}>
    <SectionHeader {...props} onMode={(next) => setMode((cur) => (cur === next ? 'none' : next))} />
    {editing && mode === 'rename' && section && onRename && <SectionRenameForm section={section} onRename={onRename} onDone={() => setMode('none')} />}
    {editing && mode === 'delete' && section && onDelete && <SectionDeleteConfirm section={section} onDelete={onDelete} onDone={() => setMode('none')} />}
    {keptOpen && <div hidden={collapsed}>{keptOpen}</div>}
    {!collapsed && <div className="today-section-body">
      {children}
      {count === 0 && emptyLabel && <p className="today-summary today-section-empty">{emptyLabel}</p>}
    </div>}
  </section>;
};

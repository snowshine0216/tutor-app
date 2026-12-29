import { useEffect, useState } from 'react';
import type { Entry } from './saving';
import { visibleUnsaved, type ParentNotice, type UnsavedItem } from './unsaved';
import './unsaved.css';

type UnsavedHandlers = {
  openParent: (notice: ParentNotice) => void;
  dismissParent: (key: string) => void;
  dismissGone: (key: string) => void;
  dismissGoneNote: (key: string) => void;
  dismissMinutes?: (key: string) => void;
  retryEntry: (entry: Entry) => void;
  viewEntry: (entry: Entry) => void;
  retryPhoto: (day: string, id: string) => void;
  dismissPhoto: (key: string) => void;
  retryDiary?: (day: string) => void;
  viewDiary?: (day: string) => void;
  openDisabled: boolean;
  openEditorKey?: string;
  lockedIds?: ReadonlySet<string>;
};

const ParentRow = ({ item, handlers }: { item: Extract<UnsavedItem, { kind: 'parent' }>; handlers: UnsavedHandlers }) => <>
  <p className="today-unsaved-text">{item.text}</p>
  <div className="today-unsaved-actions">
    <button type="button" className="today-button" disabled={item.saving || (handlers.openDisabled && item.notice.key !== handlers.openEditorKey)}
      onClick={() => handlers.openParent(item.notice)}>打开</button>
    <button type="button" className="today-button" disabled={item.saving} onClick={() => handlers.dismissParent(item.key)}>
      {item.notice.missing ? '知道了' : '不要了'}
    </button>
  </div>
</>;

const GoneRow = ({ item, handlers }: { item: Extract<UnsavedItem, { kind: 'gone-record' }>; handlers: UnsavedHandlers }) => <>
  <p className="today-unsaved-text">{item.text} <span className="today-unsaved-detail">{item.detail}</span></p>
  <div className="today-unsaved-actions">
    <button type="button" className="today-button" onClick={() => handlers.dismissGone(item.key)}>知道了</button>
  </div>
</>;

const EntryRow = ({ item, handlers }: { item: Extract<UnsavedItem, { kind: 'gone-note' | 'failed' }>; handlers: UnsavedHandlers }) => <>
  <p className="today-unsaved-text">{item.text}</p>
  <div className="today-unsaved-actions">
    {item.kind === 'failed' && item.entry.status !== 'too_long' && item.canRetry !== false && <button type="button" className="today-button"
      disabled={handlers.lockedIds?.has(item.entry.base.id)} onClick={() => handlers.retryEntry(item.entry)}>再试一次</button>}
    {item.kind === 'gone-note' && <button type="button" className="today-button"
      onClick={() => handlers.dismissGoneNote(item.key)}>知道了</button>}
    {item.kind === 'failed' && item.gone
      ? <button type="button" className="today-button" onClick={() => handlers.dismissMinutes?.(item.key)}>不要了</button>
      : <button type="button" className="today-button" onClick={() => handlers.viewEntry(item.entry)}>去看看</button>}
  </div>
</>;

const PhotoRow = ({ item, handlers }: { item: Extract<UnsavedItem, { kind: 'photo' }>; handlers: UnsavedHandlers }) => <>
  <p className="today-unsaved-text">{item.text}</p>
  <div className="today-unsaved-actions">
    {item.canRetry && <button type="button" className="today-button"
      disabled={item.busy || handlers.lockedIds?.has(item.id)}
      onClick={() => handlers.retryPhoto(item.day, item.id)}>再试一次</button>}
    <button type="button" className="today-button" disabled={item.retrying}
      onClick={() => handlers.dismissPhoto(item.key)}>{item.canRetry ? '不要了' : '知道了'}</button>
  </div>
</>;

const DiaryRow = ({ item, handlers }: { item: Extract<UnsavedItem, { kind: 'diary' }>; handlers: UnsavedHandlers }) => <>
  <p className="today-unsaved-text">{item.text}</p>
  <div className="today-unsaved-actions">
    {item.canRetry && <button type="button" className="today-button"
      onClick={() => handlers.retryDiary?.(item.day)}>再试一次</button>}
    <button type="button" className="today-button" onClick={() => handlers.viewDiary?.(item.day)}>去看看</button>
  </div>
</>;

const ItemRow = ({ item, handlers }: { item: UnsavedItem; handlers: UnsavedHandlers }) => {
  if (item.kind === 'parent') return <ParentRow item={item} handlers={handlers} />;
  if (item.kind === 'gone-record') return <GoneRow item={item} handlers={handlers} />;
  if (item.kind === 'photo') return <PhotoRow item={item} handlers={handlers} />;
  if (item.kind === 'diary') return <DiaryRow item={item} handlers={handlers} />;
  return <EntryRow item={item} handlers={handlers} />;
};

export const UnsavedNotice = ({ items, handlers }: { items: readonly UnsavedItem[]; handlers: UnsavedHandlers }) => {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { if (items.length <= 3) setExpanded(false); }, [items.length]);
  if (!items.length) return null;
  const { shown, more } = visibleUnsaved(items, expanded ? items.length : 3);
  return <div className="today-unsaved" role="status">
    <ul className="today-unsaved-list">
      {shown.map((item) => <li key={item.kind + ':' + item.key} className="today-unsaved-item">
        <ItemRow item={item} handlers={handlers} />
      </li>)}
    </ul>
    {more > 0 && <button type="button" className="today-button today-unsaved-more" onClick={() => setExpanded(true)}>还有 {more} 条</button>}
  </div>;
};

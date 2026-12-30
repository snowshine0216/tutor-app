// Parent Settings section for managing custom HTML tabs (add, replace file, delete).
import { useRef, useState, type ChangeEvent, type FormEvent, type RefObject } from 'react';
import { ApiError } from '../api';
import { createHtmlTab, deleteHtmlTab, replaceHtmlTab, type HtmlTabMeta } from '../api-html-tabs';
import { readHtmlTabFile } from '../html-tabs/file';
import { useHtmlTabs } from '../html-tabs/HtmlTabsContext';
import '../html-tabs/html-tabs.css';

type Status = { kind: 'idle' | 'ok' | 'error'; text: string };
const IDLE: Status = { kind: 'idle', text: '' };
const MAX_NAME_CHARS = 20;

const errorText = (err: unknown, fallback: string): string =>
  err instanceof ApiError && err.body.message ? err.body.message : fallback;

const checkName = (raw: string): string | null => {
  const name = raw.trim();
  const len = [...name].length;
  return len >= 1 && len <= MAX_NAME_CHARS ? name : null;
};

const useBusyGuard = () => {
  const ref = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (task: () => Promise<void>) => {
    if (ref.current) return;
    ref.current = true;
    setBusy(true);
    try { await task(); }
    finally { ref.current = false; setBusy(false); }
  };
  return { busy, run };
};

const submitNewTab = async (
  name: string, file: File, setTabs: (t: HtmlTabMeta[]) => void, setStatus: (s: Status) => void, onDone: () => void,
) => {
  const read = await readHtmlTabFile(file);
  if (!read.ok) { setStatus({ kind: 'error', text: read.message }); return; }
  try {
    setTabs(await createHtmlTab({ name, filename: read.filename, html: read.html }));
    onDone();
    setStatus({ kind: 'ok', text: `已添加「${name}」` });
  } catch (err) { setStatus({ kind: 'error', text: errorText(err, '添加失败') }); }
};

const submitReplace = async (
  tab: HtmlTabMeta, file: File, setTabs: (t: HtmlTabMeta[]) => void, setStatus: (s: Status) => void,
) => {
  const read = await readHtmlTabFile(file);
  if (!read.ok) { setStatus({ kind: 'error', text: read.message }); return; }
  try {
    setTabs(await replaceHtmlTab(tab.id, { filename: read.filename, html: read.html }));
    setStatus({ kind: 'ok', text: `已替换「${tab.name}」` });
  } catch (err) { setStatus({ kind: 'error', text: errorText(err, '替换失败') }); }
};

const submitDelete = async (tab: HtmlTabMeta, setTabs: (t: HtmlTabMeta[]) => void, setStatus: (s: Status) => void) => {
  try {
    setTabs(await deleteHtmlTab(tab.id));
    setStatus({ kind: 'ok', text: `已删除「${tab.name}」` });
  } catch (err) { setStatus({ kind: 'error', text: errorText(err, '删除失败') }); }
};

const StatusMessage = ({ status }: { status: Status }) => {
  if (status.kind === 'idle') return null;
  const cls = status.kind === 'error' ? 'bad' : 'ok';
  return <span className={cls} role={status.kind === 'error' ? 'alert' : 'status'} aria-live="polite">{status.text}</span>;
};

const AddTabForm = ({ name, busy, status, inputRef, onName, onFile, onSubmit }: {
  name: string; busy: boolean; status: Status; inputRef: RefObject<HTMLInputElement | null>;
  onName: (v: string) => void; onFile: (f: File | null) => void; onSubmit: (e: FormEvent) => void;
}) => (
  <form className="html-tab-form" onSubmit={onSubmit} noValidate>
    <div className="html-tab-fields">
      <label>标签名称<input value={name} maxLength={MAX_NAME_CHARS} disabled={busy} onChange={(e) => onName(e.target.value)} /></label>
      <label>HTML 文件<input ref={inputRef} type="file" accept=".html,.htm,text/html" disabled={busy} onChange={(e) => onFile(e.target.files?.[0] ?? null)} /></label>
    </div>
    <div className="html-tab-controls">
      <button type="submit" className="btn pri sm" disabled={busy}>添加标签</button>
      <StatusMessage status={status} />
    </div>
  </form>
);

const TabRow = ({ tab, busy, onReplace, onDelete }: {
  tab: HtmlTabMeta; busy: boolean; onReplace: (tab: HtmlTabMeta) => void; onDelete: (tab: HtmlTabMeta) => void;
}) => (
  <li className="html-tab-item">
    <div className="html-tab-meta"><strong>{tab.name}</strong><span className="html-tab-file">{tab.filename}</span></div>
    <div className="html-tab-actions">
      <button type="button" className="btn sm" aria-label={`替换${tab.name}`} disabled={busy} onClick={() => onReplace(tab)}>替换</button>
      <button type="button" className="btn sm" aria-label={`删除${tab.name}`} disabled={busy} onClick={() => onDelete(tab)}>删除</button>
    </div>
  </li>
);

const useReplacePicker = (busy: boolean, run: (t: () => Promise<void>) => Promise<void>, setTabs: (t: HtmlTabMeta[]) => void, setStatus: (s: Status) => void) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<HtmlTabMeta | null>(null);
  const open = (tab: HtmlTabMeta) => {
    if (busy) return;
    targetRef.current = tab;
    inputRef.current?.click();
  };
  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0] ?? null;
    e.target.value = '';
    const target = targetRef.current;
    targetRef.current = null;
    if (picked && target) void run(() => submitReplace(target, picked, setTabs, setStatus));
  };
  return { inputRef, open, onChange };
};

const useAddForm = (run: (t: () => Promise<void>) => Promise<void>, setTabs: (t: HtmlTabMeta[]) => void, setStatus: (s: Status) => void) => {
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reset = () => { setName(''); setFile(null); if (inputRef.current) inputRef.current.value = ''; };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = checkName(name);
    if (!trimmed) { setStatus({ kind: 'error', text: `标签名称需要 1 到 ${MAX_NAME_CHARS} 个字` }); return; }
    if (!file) { setStatus({ kind: 'error', text: '请先选择一个 HTML 文件' }); return; }
    void run(() => submitNewTab(trimmed, file, setTabs, setStatus, reset));
  };
  return { name, setName, setFile, inputRef, onSubmit };
};

export const HtmlTabsSection = () => {
  const { tabs, loadError, setTabs } = useHtmlTabs();
  const [status, setStatus] = useState<Status>(IDLE);
  const { busy, run } = useBusyGuard();
  const add = useAddForm(run, setTabs, setStatus);
  const picker = useReplacePicker(busy, run, setTabs, setStatus);
  const onDelete = (tab: HtmlTabMeta) => {
    if (!busy && window.confirm(`确定要删除「${tab.name}」吗？`)) void run(() => submitDelete(tab, setTabs, setStatus));
  };
  return <section aria-labelledby="html-tabs-heading">
      <h3 id="html-tabs-heading">自定义标签</h3>
      <p className="note">仅支持单个自包含的 UTF-8 .html 或 .htm 文件（最大 2 MiB）。不支持上传文件夹，外部样式、脚本和图片等资源会被安全策略拦截，请将所需内容内联到同一个文件中。</p>
      {loadError && <p className="bad" role="alert">暂时无法加载自定义标签列表。</p>}
      <AddTabForm name={add.name} busy={busy} status={status} inputRef={add.inputRef} onName={add.setName} onFile={add.setFile} onSubmit={add.onSubmit} />
      <input ref={picker.inputRef} type="file" accept=".html,.htm,text/html" hidden onChange={picker.onChange} />
      {tabs.length > 0 && <ul className="html-tab-list">{tabs.map((tab) => <TabRow key={tab.id} tab={tab} busy={busy} onReplace={picker.open} onDelete={onDelete} />)}</ul>}
    </section>;
};

// Sandboxed viewer for one custom HTML tab at /html?id=<id>.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api';
import { getHtmlTabHtml } from '../api-html-tabs';
import { useHtmlTabs } from '../html-tabs/HtmlTabsContext';
import { buildSandboxedSrcDoc } from '../html-tabs/sandbox';
import '../html-tabs/html-tabs.css';

const VALID_ID_RE = /^[1-9]\d*$/;
const isValidTabId = (id: string): boolean => VALID_ID_RE.test(id) && Number.isSafeInteger(Number(id));

type ViewState =
  | { id: string; kind: 'loading' }
  | { id: string; kind: 'loaded'; html: string }
  | { id: string; kind: 'missing' }
  | { id: string; kind: 'error' };

const NoticeView = ({ title, text }: { title: string; text: string }) => (
  <section className="card html-viewer">
    <h2>{title}</h2>
    <p className="note" role="status">{text}</p>
    <div className="row">
      <Link className="btn sm" to="/parent/settings">去设置管理标签</Link>
      <Link className="btn sm" to="/today">返回今天</Link>
    </div>
  </section>
);

const ViewerFrame = ({ id, title, html }: { id: string; title: string; html: string }) => (
  <section className="card html-viewer">
    <h2>{title}</h2>
    <iframe
      key={id}
      className="html-viewer-frame"
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={buildSandboxedSrcDoc(html)}
    />
  </section>
);

const useTabHtml = (id: string): ViewState => {
  const valid = isValidTabId(id);
  const [state, setState] = useState<ViewState>({ id, kind: valid ? 'loading' : 'missing' });
  useEffect(() => {
    if (!valid) return undefined;
    let active = true;
    setState({ id, kind: 'loading' });
    getHtmlTabHtml(id)
      .then(({ html }) => { if (active) setState({ id, kind: 'loaded', html }); })
      .catch((err: unknown) => {
        if (!active) return;
        setState({ id, kind: err instanceof ApiError && err.status === 404 ? 'missing' : 'error' });
      });
    return () => { active = false; };
  }, [id, valid]);
  if (!valid) return { id, kind: 'missing' };
  return state.id === id ? state : { id, kind: 'loading' };
};

export const HtmlTabPage = () => {
  const [params] = useSearchParams();
  const id = params.get('id') ?? '';
  const { tabs } = useHtmlTabs();
  const state = useTabHtml(id);
  const title = tabs.find((t) => t.id === id)?.name ?? '自定义标签';
  if (state.kind === 'loading') return <section className="card html-viewer"><h2>{title}</h2><p className="note">加载中…</p></section>;
  if (state.kind === 'missing') return <NoticeView title="自定义标签" text="这个标签已被删除或不可用。" />;
  if (state.kind === 'error') return <NoticeView title="自定义标签" text="暂时无法加载这个标签，请稍后再试。" />;
  return <ViewerFrame id={id} title={title} html={state.html} />;
};

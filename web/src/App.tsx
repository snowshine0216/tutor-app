import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router';
import { Cat } from './components/Cat';
import { CHILD_TABS, childTabs, PARENT_TABS } from './nav';
import { Placeholder } from './pages/Placeholder';
import { Lab } from './pages/Lab';
import { Settings } from './pages/Settings';
import { Costs } from './pages/Costs';
import { Check } from './pages/Check';
import { Practice } from './pages/Practice';
import { Dashboard } from './pages/Dashboard';
import { Trace } from './pages/Trace';
import { Knowledge } from './pages/Knowledge';
import { Read } from './pages/Read';
import { Talk } from './pages/Talk';
import { Today } from './pages/Today';
import { DashboardDraftGuard } from './dashboard/DashboardDraftGuard';
import { useTutor } from './tutor';

const TalkEntry = () => {
  const { followup } = useTutor();
  if (followup === undefined) return null;
  return followup ? <Talk /> : <Navigate to="/check" replace />;
};

const PAGES: Record<string, () => React.JSX.Element | null> = { '/today': Today, '/read': Read, '/parent/knowledge': Knowledge, '/parent/lab': Lab, '/parent/settings': Settings, '/parent/costs': Costs, '/check': Check, '/practice': Practice, '/parent/dashboard': Dashboard, '/parent/trace': Trace, '/talk': TalkEntry };

const TabLink = ({ to, label }: { to: string; label: string }) => (
  <NavLink to={to} role="tab" className={({ isActive }) => (isActive ? 'tab on' : 'tab')}>{label}</NavLink>
);

const ParentNav = () => (
  <nav className="subnav" aria-label="家长">
    {PARENT_TABS.map((t) => <TabLink key={t.path} to={t.path} label={t.zh} />)}
  </nav>
);

const Header = () => {
  const { bubble, mood, followup } = useTutor();
  return <header className="top">
    <div className="bar"><h1>喵老师作业辅导</h1></div>
    <div className="stage">
      <Cat mood={mood} />
      <div className="bubble" aria-live="polite">{bubble}</div>
    </div>
    <nav className="tabs" role="tablist">
      {childTabs(followup).map((t) => <TabLink key={t.path} to={t.path} label={t.zh} />)}
      <TabLink to="/parent/dashboard" label="家长" />
    </nav>
  </header>;
};

// Render pages as components, never call them as functions (their hooks must not run inside App).
const pageFor = (path: string, title: string) => {
  const Page = PAGES[path];
  return Page ? <Page /> : <Placeholder title={title} />;
};

export const App = () => {
  const inParent = useLocation().pathname.startsWith('/parent');
  return (
    <>
      <DashboardDraftGuard /><Header />
      <main>
        {inParent && <ParentNav />}
        <Routes>
          <Route path="/" element={<Navigate to="/today" replace />} />
          {[...CHILD_TABS, ...PARENT_TABS].map((t) => (
            <Route key={t.path} path={t.path} element={pageFor(t.path, t.zh)} />
          ))}
          <Route path="/parent" element={<Navigate to="/parent/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </main>
    </>
  );
};

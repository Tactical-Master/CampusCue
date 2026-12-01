import { lazy, Suspense, useEffect, useState } from 'react';
import Layout from './components/Layout';
import { WorkbenchProvider, useWorkbench } from './store/WorkbenchContext';
import type { PageKey } from './types';
import { preferenceKeys, readPreference } from './lib/filePreferences';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Students = lazy(() => import('./pages/Students'));
const PhotoWall = lazy(() => import('./pages/PhotoWall'));
const StudentProfile = lazy(() => import('./pages/StudentProfile'));
const ImportWizard = lazy(() => import('./pages/ImportWizard'));
const PhotoManager = lazy(() => import('./pages/PhotoManager'));
const RecognitionGame = lazy(() => import('./pages/RecognitionGame'));
const Risks = lazy(() => import('./pages/Risks'));
const Talks = lazy(() => import('./pages/Talks'));
const Todos = lazy(() => import('./pages/Todos'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Settings = lazy(() => import('./pages/Settings'));

const validPages: PageKey[] = ['dashboard', 'students', 'photos', 'recognition', 'import', 'photo-manager', 'risks', 'talks', 'todos', 'analytics', 'settings'];
function routeFromHash(): { page: PageKey; studentNo: string | null } {
  const [rawPage, rawStudent] = window.location.hash.replace(/^#\/?/, '').split('/');
  return { page: validPages.includes(rawPage as PageKey) ? rawPage as PageKey : 'dashboard', studentNo: rawStudent ? decodeURIComponent(rawStudent) : null };
}

function WorkbenchApp() {
  const { notify } = useWorkbench();
  const [route, setRoute] = useState(routeFromHash);
  useEffect(() => {
    const update = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    const applyPreferences = () => {
      try {
        const preferences = JSON.parse(readPreference(preferenceKeys.preferences) ?? '{}');
        document.documentElement.classList.toggle('compact-mode', !!preferences.compact);
      } catch { /* Keep the default display mode when preferences cannot be read. */ }
    };
    applyPreferences();
    window.addEventListener('campuscue-preferences-changed', applyPreferences);
    return () => {
      window.removeEventListener('campuscue-preferences-changed', applyPreferences);
      document.documentElement.classList.remove('compact-mode');
    };
  }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [route.page, route.studentNo]);
  const navigate = (page: PageKey) => { window.location.hash = `/${page}`; };
  const openStudent = (studentNo: string) => { window.location.hash = `/students/${encodeURIComponent(studentNo)}`; };
  const page = route.page;
  const studentNo = route.studentNo;

  let content;
  if (studentNo && page === 'students') content = <StudentProfile key={studentNo} studentNo={studentNo} onBack={() => navigate('students')} onNavigate={navigate} />;
  else {
    switch (page) {
      case 'dashboard': content = <Dashboard onNavigate={navigate} onOpenStudent={openStudent} />; break;
      case 'students': content = <Students onOpenStudent={openStudent} onNavigate={navigate} />; break;
      case 'photos': content = <PhotoWall onOpenStudent={openStudent} onNavigate={navigate} />; break;
      case 'recognition': content = <RecognitionGame onOpenStudent={openStudent} onNavigate={navigate} />; break;
      case 'import': content = <ImportWizard onNavigate={navigate} />; break;
      case 'photo-manager': content = <PhotoManager onNavigate={navigate} />; break;
      case 'risks': content = <Risks onOpenStudent={openStudent} />; break;
      case 'talks': content = <Talks onOpenStudent={openStudent} />; break;
      case 'todos': content = <Todos onOpenStudent={openStudent} onNavigate={navigate} />; break;
      case 'analytics': content = <Analytics />; break;
      case 'settings': content = <Settings onNotify={notify} />; break;
    }
  }

  return <Layout page={page} studentNo={studentNo} onNavigate={navigate} onOpenStudent={openStudent}><Suspense fallback={<div className="page-loading"><span />正在加载工作台…</div>}>{content}</Suspense></Layout>;
}

export default function App() {
  return <WorkbenchProvider><WorkbenchApp /></WorkbenchProvider>;
}

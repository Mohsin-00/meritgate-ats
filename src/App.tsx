import { Compass } from 'lucide-react';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { navigate, usePath } from './lib/router.tsx';
import { SessionProvider, useSession } from './lib/session.tsx';
import { Forgot, Login, RedeemLink, Register } from './pages/Auth.tsx';
import { JobBoard, JobDetail } from './pages/Careers.tsx';
import { Landing } from './pages/Landing.tsx';
import { PublicLayout } from './pages/PublicLayout.tsx';
import { ErrorBoundary } from './ui/ErrorBoundary.tsx';
import { Button, EmptyState, Loading, ToastProvider } from './ui/kit.tsx';

const Workspace = lazy(() => import('./pages/Workspace.tsx'));
const ResumeChecker = lazy(() => import('./pages/ResumeChecker.tsx').then((module) => ({ default: module.ResumeChecker })));

export function NotFound({ home }: { home: string }) {
  return <EmptyState icon={Compass} title="Page not found"><p>The link may be old or mistyped.</p><Button onClick={() => navigate(home)}>Go back home</Button></EmptyState>;
}

const PublicPage = ({ children }: { children: ReactNode }) => <PublicLayout><main className="animate-page max-w-[1100px] mx-auto px-5 sm:px-8 py-10">{children}</main></PublicLayout>;

function Routes() {
  const path = usePath().replace(/\/+$/, '') || '/';
  const { user } = useSession();
  const needsSignIn = path.startsWith('/app') && !user;
  const alreadyIn = user !== null && ['/login', '/register'].includes(path);
  useEffect(() => {
    if (needsSignIn) navigate(`/login?next=${path}`, true);
    else if (alreadyIn) navigate('/app', true);
  }, [needsSignIn, alreadyIn, path]);

  if (needsSignIn || alreadyIn) return null;
  if (path.startsWith('/app')) return <Suspense fallback={null}><Workspace path={path} /></Suspense>;
  if (path === '/') return <Landing />;
  if (path === '/login') return <Login />;
  if (path === '/register') return <Register />;
  if (path === '/forgot') return <Forgot />;
  if (path === '/join' || path === '/reset') return <RedeemLink key={path} />;
  if (path === '/careers') return <PublicPage><JobBoard /></PublicPage>;
  const job = path.match(/^\/careers\/([\w-]+)$/);
  if (job) return <PublicPage><JobDetail id={job[1]} /></PublicPage>;
  if (path === '/resume-checker') return <PublicPage><Suspense fallback={<Loading error={null} />}><ResumeChecker /></Suspense></PublicPage>;
  return <PublicPage><NotFound home="/" /></PublicPage>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <SessionProvider fallback={(error) => <div className="max-w-xl mx-auto px-5 py-24"><Loading error={error} onRetry={() => window.location.reload()} /></div>}>
          <Routes />
        </SessionProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

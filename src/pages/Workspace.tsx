import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { NotFound } from '../App.tsx';
import { navigate } from '../lib/router.tsx';
import { useSession, useUser } from '../lib/session.tsx';
import { ROLE_LABELS } from '../shared/workflow.ts';
import type { UserRole } from '../types/ats.ts';
import { Button, EmptyState } from '../ui/kit.tsx';
import { Account } from './Account.tsx';
import { AuditLog, SettingsPage, Team } from './Admin.tsx';
import { Analytics } from './Analytics.tsx';
import { CandidateDossier } from './CandidateDossier.tsx';
import { Apply, CandidateHome, MyApplication } from './CandidateHome.tsx';
import { Candidates } from './Candidates.tsx';
import { JobBoard, JobDetail } from './Careers.tsx';
import { Compare } from './Compare.tsx';
import { Dashboard } from './Dashboard.tsx';
import { Interviews } from './Interviews.tsx';
import { Intake, JobEditor, Jobs } from './Jobs.tsx';
import { Methodology } from './Methodology.tsx';
import { ResumeChecker } from './ResumeChecker.tsx';
import { ScoreCandidate, ScoringQueue } from './Scoring.tsx';
import { Shell } from './Shell.tsx';

/** First match wins. `:id` captures one path segment. The server enforces access again. */
const ROUTES: Record<UserRole, [string, (id: string) => ReactNode][]> = {
  hr_admin: [
    ['/app', () => <Dashboard />],
    ['/app/candidates', () => <Candidates key={window.location.search} />],
    ['/app/candidates/:id', (id) => <CandidateDossier key={id} id={id} />],
    ['/app/compare', () => <Compare />],
    ['/app/intake', () => <Intake />],
    ['/app/jobs', () => <Jobs />],
    ['/app/jobs/:id', (id) => <JobEditor id={id} />],
    ['/app/interviews', () => <Interviews />],
    ['/app/scoring', () => <ScoringQueue />],
    ['/app/scoring/:id', (id) => <ScoreCandidate key={id} id={id} />],
    ['/app/analytics', () => <Analytics />],
    ['/app/team', () => <Team />],
    ['/app/audit', () => <AuditLog />],
    ['/app/settings', () => <SettingsPage />],
    ['/app/methodology', () => <Methodology />],
  ],
  panelist: [
    ['/app', () => <ScoringQueue />],
    ['/app/scoring/:id', (id) => <ScoreCandidate key={id} id={id} />],
    ['/app/interviews', () => <Interviews />],
    ['/app/methodology', () => <Methodology />],
  ],
  candidate: [
    ['/app', () => <CandidateHome />],
    ['/app/applications/:id', (id) => <MyApplication key={id} id={id} />],
    ['/app/jobs', () => <JobBoard inApp />],
    ['/app/jobs/:id', (id) => <JobDetail id={id} inApp />],
    ['/app/apply/:id', (id) => <Apply key={id} jobId={id} />],
    ['/app/interviews', () => <Interviews />],
    ['/app/resume-checker', () => <ResumeChecker />],
  ],
};

function findPage(role: UserRole, path: string): ReactNode {
  for (const [pattern, render] of ROUTES[role]) {
    const match = path.match(new RegExp(`^${pattern.replace(':id', '([\\w-]+)')}$`));
    if (match) return render(match[1] ?? '');
  }
  return null;
}

function WrongRole({ needed }: { needed: UserRole }) {
  const { signOut } = useSession();
  const { role, email } = useUser();
  return (
    <EmptyState icon={Lock} title={`This page is for the ${ROLE_LABELS[needed]} role`}>
      <p>You are signed in as {email} ({ROLE_LABELS[role]}).</p>
      <span className="flex flex-wrap justify-center gap-2"><Button onClick={() => navigate('/app')}>Go to my workspace</Button><Button variant="secondary" onClick={() => void signOut()}>Use another account</Button></span>
    </EmptyState>
  );
}

export default function Workspace({ path }: { path: string }) {
  const { role } = useUser();
  const page = path === '/app/account' ? <Account /> : findPage(role, path);
  const needed = page ? undefined : (Object.keys(ROUTES) as UserRole[]).find((other) => findPage(other, path));
  return <Shell>{page ?? (needed ? <WrongRole needed={needed} /> : <NotFound home="/app" />)}</Shell>;
}

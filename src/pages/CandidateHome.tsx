import { ArrowLeft, FileText, Hourglass } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { formatDate } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import { ACTIVE_STAGES, CANDIDATE_STAGE_LABELS } from '../shared/workflow.ts';
import type { AppMessage, ApplicantIdentity, ApplicationStage, CandidateApplication, Interview, Offer, OnboardingTask, PublicJob, TimelineEvent } from '../types/ats.ts';
import { ApplicationForm } from '../ui/ApplicationForm.tsx';
import { Alert, Badge, Button, Card, ConfirmModal, EmptyState, Loading, PageHeader, StageBadge, useToast } from '../ui/kit.tsx';
import { InterviewAnswer, OnboardingCard, SurveyCard } from '../ui/lifecycle.tsx';
import { Confetti } from '../ui/motion.tsx';
import { InterviewItem, MessageThread, Timeline } from '../ui/threads.tsx';

const STEPS: { label: string; stages: ApplicationStage[] }[] = [
  { label: 'Blind review', stages: ['blind_review'] },
  { label: 'Interview', stages: ['interview_panel'] },
  { label: 'Evaluation', stages: ['calibration'] },
  { label: 'Decision', stages: ['offer', 'hired', 'rejected', 'withdrawn'] },
];

function Progress({ stage }: { stage: ApplicationStage }) {
  const current = STEPS.findIndex((step) => step.stages.includes(stage));
  const ended = stage === 'rejected' || stage === 'withdrawn';
  return (
    <ol className="grid grid-cols-4 gap-2" aria-label="Application progress">
      {STEPS.map((step, index) => (
        <li key={step.label} aria-current={index === current ? 'step' : undefined}>
          <span className="block h-1.5 rounded-full bg-sunken overflow-hidden" aria-hidden>{index <= current && <span className={`animate-bar-grow block h-full rounded-full ${ended ? 'bg-muted' : 'bg-mark'}`} style={{ animationDelay: `${index * 140}ms` }} />}</span>
          <span className={`block text-xs mt-1.5 ${index === current ? 'font-bold text-ink' : 'text-muted'}`}>{step.label}</span>
        </li>
      ))}
    </ol>
  );
}

export function CandidateHome() {
  const user = useUser();
  const { data, error, reload } = useApi<{ applications: CandidateApplication[] }>('/applications');
  if (user.staffRequestPending) {
    return <EmptyState icon={Hourglass} title={`Thank you, ${user.name.split(' ')[0]}. HR is reviewing your access`}><p>Sign in again after HR approves it, and your staff workspace will open.</p></EmptyState>;
  }
  if (!data) return <Loading error={error} onRetry={reload} />;
  return (
    <div>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} description="Track every application in one place." actions={<Button onClick={() => navigate('/app/jobs')}>Find roles</Button>} />
      {data.applications.length === 0 ? (
        <EmptyState icon={FileText} title="No applications yet"><p>Check your resume first, or go straight to the open roles.</p><Button variant="secondary" onClick={() => navigate('/app/resume-checker')}>Check my resume</Button></EmptyState>
      ) : (
        <ul className="stagger grid gap-4 lg:grid-cols-2">
          {data.applications.map((app) => (
            <li key={app.id} className="bg-surface border border-line rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div><Link to={`/app/applications/${app.id}`} className="font-display text-lg font-bold text-ink hover:text-brand">{app.jobTitle}</Link><p className="text-xs text-muted mt-0.5">Applied {formatDate(app.createdAt)} as <span className="font-mono">{app.blindCode}</span></p></div>
                <StageBadge stage={app.stage} labels={CANDIDATE_STAGE_LABELS} />
              </div>
              <Progress stage={app.stage} />
              {app.stage === 'offer' && <Alert tone="success"><Link to={`/app/applications/${app.id}`} className="font-semibold underline">You have an offer. Review and respond.</Link></Alert>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface ApplicationView {
  application: CandidateApplication;
  feedback: string;
  interviews: Interview[];
  offers: Offer[];
  messages: AppMessage[];
  timeline: TimelineEvent[];
  identity: ApplicantIdentity | null;
  onboarding: OnboardingTask[];
  survey: { rating: number } | null;
}

export function MyApplication({ id }: { id: string }) {
  const { data, error, reload } = useApi<ApplicationView>(`/applications/${id}`);
  const [confirming, setConfirming] = useState<'accept' | 'decline' | 'withdraw' | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { application: app, identity } = data;
  const offer = data.offers.find((entry) => ['pending', 'accepted'].includes(entry.status));
  const act = (path: string, body: unknown, message: string) => async () => {
    await api('POST', path, body);
    notify(message);
    await reload();
  };
  return (
    <div className="space-y-5">
      <Link to="/app" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden />My applications</Link>
      <PageHeader title={app.jobTitle} description={<>{app.department} · reviewed as <span className="font-mono">{app.blindCode}</span></>} actions={<><StageBadge stage={app.stage} labels={CANDIDATE_STAGE_LABELS} />{ACTIVE_STAGES.includes(app.stage) && <Button variant="secondary" onClick={() => setConfirming('withdraw')}>Withdraw</Button>}</>} />
      <Card><Progress stage={app.stage} /></Card>
      {offer && (
        <Card title={offer.status === 'pending' ? 'Your offer' : 'Offer accepted'} description={offer.status === 'pending' ? `Please respond by ${formatDate(offer.expiresAt)}.` : 'Congratulations! The HR team will be in touch.'}>
          <p className="font-display text-2xl font-bold text-ink">{offer.salary}</p><p className="text-sm text-soft mt-1">Starting {formatDate(offer.startDate)}</p>
          {offer.message && <p className="text-sm text-soft mt-4 whitespace-pre-wrap">{offer.message}</p>}
          {offer.status === 'pending' && <div className="flex gap-2 mt-5"><Button onClick={() => setConfirming('accept')}>Accept offer</Button><Button variant="secondary" onClick={() => setConfirming('decline')}>Decline</Button></div>}
        </Card>
      )}
      {app.stage === 'hired' && <OnboardingCard applicationId={id} tasks={data.onboarding} onChange={reload} />}
      {data.feedback && <Card title="Feedback from the team"><p className="text-sm text-soft whitespace-pre-wrap">{data.feedback}</p></Card>}
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr] items-start">
        <div className="space-y-5">
          <Card title="Interviews">{data.interviews.length === 0 ? <p className="text-sm text-muted">None scheduled yet.</p> : <div className="divide-y divide-line-soft -my-4">{data.interviews.map((item) => <InterviewItem key={item.id} interview={item}><InterviewAnswer interview={item} onDone={reload} /></InterviewItem>)}</div>}</Card>
          <Card title="Messages"><MessageThread applicationId={id} jobTitle={app.jobTitle} messages={data.messages} viewer="candidate" onSent={reload} /></Card>
          {['hired', 'rejected'].includes(app.stage) && !data.survey && <SurveyCard applicationId={id} onDone={reload} />}
        </div>
        <div className="space-y-5">
          <Card title="History"><Timeline events={data.timeline} labels={CANDIDATE_STAGE_LABELS} /></Card>
          <Card title="What reviewers see"><p className="text-sm text-soft whitespace-pre-wrap">{app.workSummary}</p><div className="flex flex-wrap gap-1.5 mt-3">{app.skills.map((skill) => <Badge key={skill}>{skill}</Badge>)}</div></Card>
          {identity && <Card title="What stays private"><p className="text-sm text-soft break-words">{[identity.fullName, identity.email, identity.phone, `${identity.university}, ${identity.graduationYear}`].join(' · ')}</p></Card>}
        </div>
      </div>
      {confirming === 'withdraw' && <ConfirmModal title="Withdraw this application?" body={<p>This cannot be undone, but you can apply again while the role is open.</p>} confirmLabel="Withdraw" danger onClose={() => setConfirming(null)} onConfirm={act(`/applications/${id}/withdraw`, {}, 'Application withdrawn.')} />}
      {offer && confirming === 'accept' && <ConfirmModal title="Accept this offer?" body={<p>{offer.salary}, starting {formatDate(offer.startDate)}.</p>} confirmLabel="Accept offer" onClose={() => setConfirming(null)} onConfirm={async () => { await act(`/offers/${offer.id}/respond`, { accept: true }, 'Offer accepted. Congratulations!')(); setCelebrating(true); }} />}
      {celebrating && <Confetti onDone={() => setCelebrating(false)} />}
      {offer && confirming === 'decline' && <ConfirmModal title="Decline this offer?" body={<p>This closes your application.</p>} confirmLabel="Decline offer" danger onClose={() => setConfirming(null)} onConfirm={act(`/offers/${offer.id}/respond`, { accept: false }, 'Offer declined.')} />}
    </div>
  );
}

export function Apply({ jobId }: { jobId: string }) {
  const user = useUser();
  const notify = useToast();
  const { data, error, reload } = useApi<{ job: PublicJob }>(`/public/jobs/${jobId}`);
  const existing = useApi<{ applications: CandidateApplication[] }>('/applications');
  if (!data || !existing.data) return <Loading error={error || existing.error} onRetry={() => { void reload(); void existing.reload(); }} />;
  const applied = existing.data.applications.find((app) => app.jobId === jobId && app.stage !== 'withdrawn');
  if (applied) return <EmptyState icon={FileText} title="You have already applied for this role"><Button onClick={() => navigate(`/app/applications/${applied.id}`)}>View my application</Button></EmptyState>;
  if (!data.job.acceptingApplications) return <EmptyState icon={FileText} title="This role is no longer accepting applications"><Button onClick={() => navigate('/app/jobs')}>See open roles</Button></EmptyState>;
  return (
    <div>
      <Link to={`/app/jobs/${jobId}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink mb-4"><ArrowLeft className="w-4 h-4" aria-hidden />Role details</Link>
      <PageHeader title={`Apply: ${data.job.title}`} description={data.job.compensationRange} />
      <ApplicationForm
        job={data.job} identity={{ fullName: user.name, email: user.email, phone: user.phone, university: user.university, graduationYear: user.graduationYear }}
        previous={existing.data.applications.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0]}
        onSubmitted={({ id, blindCode }) => { notify(`Submitted. Reviewers will know you as ${blindCode}.`); navigate(`/app/applications/${id}`); }}
      />
    </div>
  );
}

import { CheckCircle2, FilePlus2 } from 'lucide-react';
import { daysSince, plural, timeAgo } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import { ACTIVE_STAGES, STAGE_LABELS } from '../shared/workflow.ts';
import type { ApplicationStage, Interview, StaffApplication, StaffJob } from '../types/ats.ts';
import { BarList } from '../ui/charts.tsx';
import { Button, Card, Loading, PageHeader, Stat } from '../ui/kit.tsx';
import { InterviewItem } from '../ui/threads.tsx';
import { computePipelineFunnel, computeRoleMetrics } from '../utils/chartMetrics.ts';

const STALE_DAYS = 7;

interface Activity {
  accessRequests: number;
  events: { id: number; applicationId: string; blindCode: string; jobTitle: string; isNew: boolean; toStage: ApplicationStage; actor: string; at: string }[];
}

export function Dashboard() {
  const user = useUser();
  const applications = useApi<{ applications: StaffApplication[] }>('/applications');
  const jobs = useApi<{ jobs: StaffJob[] }>('/jobs');
  const interviews = useApi<{ interviews: Interview[] }>('/interviews');
  const { data: activity } = useApi<Activity>('/admin/activity');
  if (!applications.data || !jobs.data || !interviews.data) {
    return <Loading error={applications.error || jobs.error || interviews.error} onRetry={() => { void applications.reload(); void jobs.reload(); void interviews.reload(); }} />;
  }
  const apps = applications.data.applications;
  const active = apps.filter((app) => ACTIVE_STAGES.includes(app.stage));
  const openJobs = jobs.data.jobs.filter((job) => job.status === 'open');
  const upcoming = interviews.data.interviews.filter((item) => item.status === 'scheduled' && Date.parse(item.startsAt) + item.durationMin * 60_000 > Date.now());
  const scheduled = new Set(interviews.data.interviews.filter((item) => item.status === 'scheduled').map((item) => item.applicationId));

  const group = (list: StaffApplication[], text: string, stage = '') => ({
    count: list.length, text: `${list.length === 1 ? 'candidate' : 'candidates'} ${text}`,
    to: list.length === 1 ? `/app/candidates/${list[0].id}` : `/app/candidates${stage && `?stage=${stage}`}`,
  });
  const requests = activity?.accessRequests ?? 0;
  const newTimes = upcoming.filter((item) => item.candidateResponse === 'reschedule').length;
  const tasks = [
    { count: requests, text: `${requests === 1 ? 'person' : 'people'} asking for staff access`, to: '/app/team' },
    { count: newTimes, text: `${newTimes === 1 ? 'candidate' : 'candidates'} asking for another interview time`, to: '/app/interviews' },
    group(active.filter((app) => app.stage === 'calibration'), 'ready for a decision', 'calibration'),
    group(active.filter((app) => app.stage === 'interview_panel' && !scheduled.has(app.id)), 'waiting for an interview to be scheduled', 'interview_panel'),
    group(active.filter((app) => app.stage === 'blind_review'), 'waiting for a first review', 'blind_review'),
    group(active.filter((app) => daysSince(app.stageChangedAt) >= STALE_DAYS), `with no movement for ${STALE_DAYS} days or more`),
  ].filter((task) => task.count > 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${user.name.split(' ')[0]}`} description="What needs your attention today." actions={<Button icon={FilePlus2} onClick={() => navigate('/app/intake')}>Add a CV</Button>} />
      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Open roles" value={openJobs.length} note={plural(openJobs.reduce((sum, job) => sum + Math.max(0, job.openings - job.hiredCount), 0), 'seat') + ' to fill'} />
        <Stat label="Active candidates" value={active.length} />
        <Stat label="Upcoming interviews" value={upcoming.length} />
        <Stat label="Hires" value={apps.filter((app) => app.stage === 'hired').length} />
      </div>
      <div className="stagger grid gap-6 lg:grid-cols-2 items-start">
        <Card title="To do">
          {jobs.data.jobs.length === 0 && <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-soft mb-4"><span>Start by creating your first role.</span><Button size="sm" onClick={() => navigate('/app/jobs')}>Go to jobs</Button></div>}
          {tasks.length === 0 ? jobs.data.jobs.length > 0 && <p className="flex items-center gap-2 text-sm text-soft"><CheckCircle2 className="w-4 h-4 text-brand" aria-hidden />Nothing is waiting on you.</p> : (
            <ul className="divide-y divide-line-soft">
              {tasks.map((task) => (
                <li key={task.text}>
                  <Link to={task.to} className="flex items-baseline gap-3 py-3 text-sm hover:text-brand">
                    <span className="font-display text-lg font-bold tabular-nums w-7 shrink-0">{task.count}</span><span>{task.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Next interviews" actions={<Button size="sm" variant="ghost" onClick={() => navigate('/app/interviews')}>See all</Button>}>
          {upcoming.length === 0 ? <p className="text-sm text-muted">No interviews are scheduled.</p> : <div className="divide-y divide-line-soft -my-4">{upcoming.slice(0, 3).map((item) => <InterviewItem key={item.id} interview={item} showCandidate />)}</div>}
        </Card>
        <Card title="Where candidates are" description="Select a stage to see who is in it.">
          <BarList items={computePipelineFunnel(apps).map((stage) => ({ key: stage.stage, label: stage.label, value: stage.count }))} onSelect={(stage) => navigate(`/app/candidates?stage=${stage}`)} />
        </Card>
        <Card title="Average skill match by role" description="Open roles only.">
          {openJobs.length === 0 && <p className="text-sm text-muted">No roles are open yet.</p>}
          <BarList
            max={100}
            items={computeRoleMetrics(openJobs, apps).map((role) => ({ key: role.jobId, label: role.title, value: role.applicantCount ? role.avgSkillMatch : null, display: role.applicantCount ? `${role.avgSkillMatch}%` : '—', detail: plural(role.applicantCount, 'applicant') }))}
            onSelect={(id) => navigate(`/app/candidates?job=${id}`)}
          />
        </Card>
        {activity && activity.events.length > 0 && (
          <Card title="Recent activity" className="lg:col-span-2">
            <ul className="divide-y divide-line-soft -my-3">
              {activity.events.map((event) => (
                <li key={event.id} className="py-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                  <span><Link to={`/app/candidates/${event.applicationId}`} className="font-mono font-semibold text-ink hover:text-brand">{event.blindCode}</Link> <span className="text-soft">{event.isNew ? 'joined blind review' : `moved to ${STAGE_LABELS[event.toStage]}`} · {event.jobTitle}</span></span>
                  <span className="text-xs text-muted">{event.actor && `${event.actor} · `}{timeAgo(event.at)}</span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

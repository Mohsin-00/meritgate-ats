import { ArrowLeft, Bell, Bookmark, BookmarkCheck, Briefcase, Clock, MapPin, Search, Share2, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { formatDate, plural } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import type { PublicJob } from '../types/ats.ts';
import { Alert, Badge, Button, Card, EmptyState, Field, Loading, Modal, ModalActions, PageHeader, useAction, useToast } from '../ui/kit.tsx';

/** Saved roles, for signed-in candidates. */
function useSavedJobs() {
  const { user } = useSession();
  const enabled = user?.role === 'candidate';
  const { data, reload } = useApi<{ jobIds: string[] }>(enabled ? '/saved-jobs' : null);
  const notify = useToast();
  const saved = new Set(data?.jobIds);
  const toggle = async (id: string) => {
    try {
      await api(saved.has(id) ? 'DELETE' : 'PUT', `/saved-jobs/${id}`);
      await reload();
    } catch (err) {
      notify(messageOf(err), 'error');
    }
  };
  return { enabled, saved, toggle };
}

function JobFacts({ job }: { job: PublicJob }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      <span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5" aria-hidden />{job.location}</span>
      <span className="inline-flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" aria-hidden />{job.employmentType}</span>
      <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" aria-hidden />{plural(job.openings, 'opening')}</span>
      {job.closesAt && <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden />Apply by {formatDate(job.closesAt)}</span>}
    </p>
  );
}

interface JobAlert { keywords: string; department: string }

function AlertModal({ existing, departments, onDone, onClose }: { existing: JobAlert | null; departments: string[]; onDone: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState(existing ?? { keywords: '', department: '' });
  const { busy, error, run } = useAction();
  const notify = useToast();
  const save = (work: () => Promise<unknown>, message: string) => run(async () => { await work(); await onDone(); notify(message); onClose(); });
  return (
    <Modal title="Job alert" onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(() => api('PUT', '/job-alert', form), 'Alert saved.'); }}>
        {error && <Alert>{error}</Alert>}
        <p className="text-sm text-soft">You get a notification here when a matching role opens.</p>
        <Field label="Skills or words" hint="Separate with commas. Any one of them is enough. Leave empty for every role."><input maxLength={200} value={form.keywords} onChange={(event) => setForm({ ...form, keywords: event.target.value })} placeholder="SQL, data, remote" className="field" /></Field>
        <Field label="Department"><select value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} className="field"><option value="">Any department</option>{[...new Set([...departments, ...(form.department ? [form.department] : [])])].map((name) => <option key={name}>{name}</option>)}</select></Field>
        <ModalActions>
          {existing && <Button variant="ghost" disabled={busy} onClick={() => void save(() => api('DELETE', '/job-alert'), 'Alert turned off.')}>Turn off</Button>}
          <Button type="submit" busy={busy}>Save alert</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

const SIMILAR = 3;

function SimilarRoles({ job, inApp }: { job: PublicJob; inApp: boolean }) {
  const { data } = useApi<{ jobs: PublicJob[] }>('/public/jobs');
  const skills = new Set(job.requiredSkills.map((skill) => skill.toLowerCase()));
  const closeness = (other: PublicJob) => other.requiredSkills.filter((skill) => skills.has(skill.toLowerCase())).length + (other.department === job.department ? 1 : 0);
  const similar = (data?.jobs ?? []).filter((other) => other.id !== job.id && closeness(other) > 0).sort((a, b) => closeness(b) - closeness(a)).slice(0, SIMILAR);
  if (similar.length === 0) return null;
  return (
    <section>
      <h2 className="font-display text-base font-bold text-ink mb-3">Similar roles</h2>
      <ul className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {similar.map((other) => <li key={other.id} className="card-interactive bg-surface border border-line rounded-2xl p-5 space-y-2"><Link to={jobPath(other.id, inApp)} className="font-display font-bold text-ink hover:text-brand">{other.title}</Link><p className="text-sm text-soft">{other.compensationRange}</p><JobFacts job={other} /></li>)}
      </ul>
    </section>
  );
}

const jobPath = (id: string, inApp: boolean): string => (inApp ? `/app/jobs/${id}` : `/careers/${id}`);

export function JobBoard({ inApp = false }: { inApp?: boolean }) {
  const { data, error, reload } = useApi<{ jobs: PublicJob[] }>('/public/jobs');
  const { enabled, saved, toggle } = useSavedJobs();
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [type, setType] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);
  const [editingAlert, setEditingAlert] = useState(false);
  const alert = useApi<{ alert: JobAlert | null }>(enabled ? '/job-alert' : null);
  const jobs = data?.jobs ?? [];
  const departments = useMemo(() => [...new Set(jobs.map((job) => job.department))].sort(), [jobs]);
  const term = query.trim().toLowerCase();
  const visible = jobs.filter(
    (job) =>
      (!term || [job.title, job.department, job.location, ...job.requiredSkills].join(' ').toLowerCase().includes(term)) &&
      (!department || job.department === department) && (!type || job.employmentType === type) && (!savedOnly || saved.has(job.id)),
  );
  return (
    <div>
      <PageHeader title="Open roles" description="Every role lists its duties, required skills and pay up front. Your name and school stay hidden during review." actions={alert.data && <Button variant="secondary" icon={Bell} onClick={() => setEditingAlert(true)}>{alert.data.alert ? 'Job alert is on' : 'Create job alert'}</Button>} />
      <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] mb-5">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" aria-label="Search roles" placeholder="Search title, skill or location" value={query} onChange={(e) => setQuery(e.target.value)} className="field pl-10!" />
        </div>
        <select aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} className="field">
          <option value="">All departments</option>
          {departments.map((name) => <option key={name}>{name}</option>)}
        </select>
        <select aria-label="Employment type" value={type} onChange={(e) => setType(e.target.value)} className="field">
          <option value="">Any type</option>
          {['Full-Time', 'Part-Time', 'Hybrid', 'Remote'].map((name) => <option key={name}>{name}</option>)}
        </select>
        {enabled && <Button variant={savedOnly ? 'primary' : 'secondary'} icon={Bookmark} aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>Saved</Button>}
      </div>
      {!data ? <Loading error={error} onRetry={reload} /> : visible.length === 0 ? (
        <EmptyState icon={Briefcase} title={jobs.length ? 'No roles match your filters' : 'No roles are open right now'}>
          <p>{jobs.length ? 'Try a different search or clear a filter.' : 'Please check back soon.'}</p>
        </EmptyState>
      ) : (
        <ul className="stagger space-y-3">
          {visible.map((job) => (
            <li key={job.id} className="card-interactive bg-surface border border-line rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 hover:border-mark transition-colors">
              <div className="min-w-0 space-y-2">
                <Link to={jobPath(job.id, inApp)} className="font-display text-lg font-bold text-ink hover:text-brand">{job.title}</Link>
                <p className="text-sm text-soft">{job.department} · <span className="font-medium">{job.compensationRange}</span></p>
                <JobFacts job={job} />
              </div>
              <div className="flex items-center gap-2">
                {enabled && (
                  <Button variant="ghost" icon={saved.has(job.id) ? BookmarkCheck : Bookmark} aria-pressed={saved.has(job.id)} onClick={() => void toggle(job.id)}>
                    {saved.has(job.id) ? 'Saved' : 'Save'}
                  </Button>
                )}
                <Button variant="secondary" onClick={() => navigate(jobPath(job.id, inApp))}>View role</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editingAlert && alert.data && <AlertModal existing={alert.data.alert} departments={departments} onDone={alert.reload} onClose={() => setEditingAlert(false)} />}
    </div>
  );
}

export function JobDetail({ id, inApp = false }: { id: string; inApp?: boolean }) {
  const { user } = useSession();
  const { data, error, reload } = useApi<{ job: PublicJob }>(`/public/jobs/${id}`);
  const { enabled, saved, toggle } = useSavedJobs();
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { job } = data;
  const share = async () => {
    const url = `${window.location.origin}/careers/${job.id}`;
    try {
      if (navigator.share) await navigator.share({ title: job.title, url });
      else {
        await navigator.clipboard.writeText(url);
        notify('Link copied.');
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') notify('Could not share the link.', 'error');
    }
  };
  const isStaff = user !== null && user.role !== 'candidate';
  return (
    <div className="space-y-5">
      <Link to={inApp ? '/app/jobs' : '/careers'} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink no-print"><ArrowLeft className="w-4 h-4" aria-hidden />All roles</Link>
      <PageHeader
        title={job.title} description={`${job.department} · ${job.compensationRange}`}
        actions={<>
          <Button variant="secondary" icon={Share2} onClick={() => void share()}>Share</Button>
          {enabled && <Button variant="secondary" icon={saved.has(job.id) ? BookmarkCheck : Bookmark} onClick={() => void toggle(job.id)}>{saved.has(job.id) ? 'Saved' : 'Save'}</Button>}
          {job.acceptingApplications && !isStaff && (
            <Button onClick={() => navigate(user ? `/app/apply/${job.id}` : `/login?next=/app/apply/${job.id}`)}>Apply now</Button>
          )}
        </>}
      />
      <JobFacts job={job} />
      {!job.acceptingApplications && <Badge tone="warn">This role is no longer accepting applications</Badge>}
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr] items-start">
        <Card title="What you will do">
          <ul className="list-disc pl-5 space-y-2 text-sm text-soft leading-relaxed">{job.duties.map((duty) => <li key={duty}>{duty}</li>)}</ul>
        </Card>
        <div className="space-y-5">
          <Card title="What we look for">
            <div className="flex flex-wrap gap-1.5">{job.requiredSkills.map((skill) => <Badge key={skill}>{skill}</Badge>)}</div>
            <p className="text-sm text-soft mt-4">{job.educationRequirement}</p>
            <p className="text-sm text-soft mt-1">{job.minYears ? `${job.minYears}+ years of experience` : 'Open to new graduates'}</p>
          </Card>
          <Card title="How you will be assessed">
            <p className="text-sm text-soft">A structured interview, the same for every candidate, covering {job.competencies.join(', ').toLowerCase()}.</p>
          </Card>
        </div>
      </div>
      <SimilarRoles job={job} inApp={inApp} />
    </div>
  );
}

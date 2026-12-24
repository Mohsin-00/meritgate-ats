import { ArrowLeft, Briefcase, Copy, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { formatDate, plural, splitList } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useApi } from '../lib/useApi.ts';
import type { BarsQuestion, EmploymentType, JobStatus, QuestionCategory, StaffJob } from '../types/ats.ts';
import { ApplicationForm } from '../ui/ApplicationForm.tsx';
import { Alert, Badge, Button, Card, ConfirmModal, EmptyState, Field, Loading, PageHeader, Tabs, useAction, useToast, type Tone } from '../ui/kit.tsx';

const STATUS: Record<JobStatus, { label: string; tone: Tone }> = { open: { label: 'Open', tone: 'brand' }, draft: { label: 'Draft', tone: 'warn' }, closed: { label: 'Closed', tone: 'neutral' } };

export function Jobs() {
  const { data, error, reload } = useApi<{ jobs: StaffJob[] }>('/jobs');
  const [filter, setFilter] = useState<'all' | JobStatus>('all');
  const [removing, setRemoving] = useState<StaffJob | null>(null);
  const notify = useToast();
  const attempt = async (work: () => Promise<unknown>, message: string) => {
    try {
      await work();
      notify(message);
      await reload();
    } catch (err) {
      notify(messageOf(err), 'error');
    }
  };
  if (!data) return <Loading error={error} onRetry={reload} />;
  const jobs = data.jobs.filter((job) => filter === 'all' || job.status === filter);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <PageHeader title="Jobs" description="Each role needs clear duties, skills and a fixed interview script before it opens." actions={<Button icon={Plus} onClick={() => navigate('/app/jobs/new')}>New job</Button>} />
      <Tabs label="Job status" active={filter} onChange={setFilter} items={[{ key: 'all', label: 'All', count: data.jobs.length }, ...(['open', 'draft', 'closed'] as const).map((key) => ({ key, label: STATUS[key].label, count: data.jobs.filter((job) => job.status === key).length }))]} />
      {jobs.length === 0 ? <div className="mt-5"><EmptyState icon={Briefcase} title="No jobs here yet" /></div> : (
        <ul className="space-y-3 mt-5">
          {jobs.map((job) => (
            <li key={job.id} className="bg-surface border border-line rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <p className="flex flex-wrap items-center gap-2.5"><Link to={`/app/jobs/${job.id}`} className="font-display text-lg font-bold text-ink hover:text-brand">{job.title}</Link><Badge tone={STATUS[job.status].tone}>{STATUS[job.status].label}</Badge>{job.status === 'open' && job.closesAt && job.closesAt < today && <Badge tone="warn">Past closing date</Badge>}</p>
                <p className="text-sm text-soft">{job.department} · {job.location} · {job.compensationRange}</p>
                <p className="text-xs text-muted"><Link to={`/app/candidates?job=${job.id}`} className="underline hover:text-ink">{plural(job.applicantCount, 'applicant')}</Link> · {job.hiredCount} of {job.openings} filled{job.closesAt && ` · closes ${formatDate(job.closesAt)}`}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {job.status !== 'draft' && <Button size="sm" variant="ghost" icon={ExternalLink} onClick={() => navigator.clipboard.writeText(`${window.location.origin}/careers/${job.id}`).then(() => notify('Public link copied.'), () => notify('Could not copy the link.', 'error'))}>Copy link</Button>}
                <Button size="sm" variant="ghost" icon={Pencil} onClick={() => navigate(`/app/jobs/${job.id}`)}>Edit</Button>
                <Button size="sm" variant="ghost" icon={Copy} onClick={() => void attempt(() => api('POST', `/jobs/${job.id}/duplicate`), 'Copied as a draft.')}>Duplicate</Button>
                {job.applicantCount === 0 && <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setRemoving(job)}>Delete</Button>}
                <Button size="sm" variant="secondary" onClick={() => void attempt(() => api('POST', `/jobs/${job.id}/status`, { status: job.status === 'open' ? 'closed' : 'open' }), job.status === 'open' ? 'Job closed.' : 'Job is open.')}>{job.status === 'open' ? 'Close' : job.status === 'draft' ? 'Publish' : 'Reopen'}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {removing && <ConfirmModal title={`Delete ${removing.title}?`} body={<p>This cannot be undone.</p>} confirmLabel="Delete job" danger onClose={() => setRemoving(null)} onConfirm={async () => { await api('DELETE', `/jobs/${removing.id}`); notify('Job deleted.'); await reload(); }} />}
    </div>
  );
}

const CATEGORIES: QuestionCategory[] = ['Job Knowledge', 'Behavioral', 'Situational', 'Willingness'];
const blankQuestion = (category: QuestionCategory): BarsQuestion => ({ id: crypto.randomUUID(), category, prompt: '', anchor1: '', anchor3: '', anchor5: '' });

function JobForm({ job }: { job: StaffJob | null }) {
  const [form, setForm] = useState({
    title: job?.title ?? '', department: job?.department ?? '', location: job?.location ?? '', employmentType: job?.employmentType ?? ('Full-Time' as EmploymentType),
    compensationRange: job?.compensationRange ?? '', status: job?.status ?? ('draft' as JobStatus), openings: job?.openings ?? 1, minYears: job?.minYears ?? 0,
    closesAt: job?.closesAt ?? '', duties: job?.duties.join('\n') ?? '', skills: job?.requiredSkills.join(', ') ?? '', education: job?.educationRequirement ?? '',
  });
  const [questions, setQuestions] = useState<BarsQuestion[]>(job?.interviewQuestions ?? [blankQuestion('Job Knowledge'), blankQuestion('Behavioral')]);
  const { busy, error, fields, run } = useAction();
  const notify = useToast();
  const text = (key: 'title' | 'department' | 'location' | 'compensationRange' | 'education') => ({ required: true, value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }), className: 'field' });
  const editQuestion = (index: number, patch: Partial<BarsQuestion>) => setQuestions(questions.map((question, i) => (i === index ? { ...question, ...patch } : question)));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await api(job ? 'PUT' : 'POST', job ? `/jobs/${job.id}` : '/jobs', {
        title: form.title, department: form.department, location: form.location, employmentType: form.employmentType, compensationRange: form.compensationRange,
        status: form.status, openings: form.openings, minYears: form.minYears, closesAt: form.closesAt || null, duties: splitList(form.duties, '\n'),
        requiredSkills: splitList(form.skills, ','), educationRequirement: form.education, interviewQuestions: questions,
      });
      notify(job ? 'Job saved.' : 'Job created.');
      navigate('/app/jobs');
    });
  };
  return (
    <form onSubmit={submit} className="space-y-5 max-w-4xl">
      <Link to="/app/jobs" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden />All jobs</Link>
      <PageHeader title={job ? 'Edit job' : 'New job'} />
      <Card title="Role">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Job title" error={fields.title}><input {...text('title')} /></Field>
          <Field label="Department" error={fields.department}><input {...text('department')} /></Field>
          <Field label="Location" error={fields.location}><input {...text('location')} /></Field>
          <Field label="Employment type"><select value={form.employmentType} onChange={(event) => setForm({ ...form, employmentType: event.target.value as EmploymentType })} className="field">{['Full-Time', 'Part-Time', 'Hybrid', 'Remote'].map((type) => <option key={type}>{type}</option>)}</select></Field>
          <Field label="Compensation range" error={fields.compensationRange} hint="Shown to candidates"><input {...text('compensationRange')} placeholder="PKR 180,000 – 240,000 / month" /></Field>
          <Field label="Status"><select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as JobStatus })} className="field"><option value="draft">Draft (hidden)</option><option value="open">Open</option><option value="closed">Closed</option></select></Field>
          <Field label="Openings" error={fields.openings} hint="The role closes itself when all are filled"><input type="number" required min={1} max={500} value={form.openings} onChange={(event) => setForm({ ...form, openings: event.target.valueAsNumber || 1 })} className="field" /></Field>
          <Field label="Closing date (optional)" error={fields.closesAt}><input type="date" value={form.closesAt} onChange={(event) => setForm({ ...form, closesAt: event.target.value })} className="field" /></Field>
        </div>
      </Card>
      <Card title="Duties and requirements">
        <div className="space-y-4">
          <Field label="Duties" error={fields.duties} hint="One per line, at least two"><textarea required rows={5} value={form.duties} onChange={(event) => setForm({ ...form, duties: event.target.value })} className="field" /></Field>
          <Field label="Required skills" error={fields.requiredSkills} hint="Separate with commas, at least two. Candidates are matched against these."><input required value={form.skills} onChange={(event) => setForm({ ...form, skills: event.target.value })} className="field" /></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Education requirement" error={fields.educationRequirement}><input {...text('education')} /></Field>
            <Field label="Minimum years of experience" error={fields.minYears} hint="Flags candidates below it; never rejects them"><input type="number" required min={0} max={40} value={form.minYears} onChange={(event) => setForm({ ...form, minYears: event.target.valueAsNumber || 0 })} className="field" /></Field>
          </div>
        </div>
      </Card>
      <Card title="Interview script" description="Every candidate gets these questions in this order. Anchors describe what each score looks like." actions={questions.length < 12 && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setQuestions([...questions, blankQuestion(CATEGORIES[questions.length % 4])])}>Add question</Button>}>
        <div className="space-y-6">
          {questions.map((question, index) => (
            <fieldset key={question.id} className="border border-line rounded-2xl p-4 space-y-3">
              <legend className="px-2 text-sm font-bold text-ink">Question {index + 1}</legend>
              <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
                <Field label="Competency"><select value={question.category} onChange={(event) => editQuestion(index, { category: event.target.value as QuestionCategory })} className="field">{CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></Field>
                {questions.length > 2 && <Button variant="ghost" icon={Trash2} onClick={() => setQuestions(questions.filter((_, i) => i !== index))}>Remove</Button>}
              </div>
              <Field label="Question" error={fields[`interviewQuestions.${index}.prompt`]}><textarea required minLength={8} rows={2} value={question.prompt} onChange={(event) => editQuestion(index, { prompt: event.target.value })} className="field" /></Field>
              <div className="grid md:grid-cols-3 gap-3">
                {([['anchor1', '1 · Poor'], ['anchor3', '3 · Average'], ['anchor5', '5 · Excellent']] as const).map(([key, label]) => <Field key={key} label={label} error={fields[`interviewQuestions.${index}.${key}`]}><textarea required minLength={5} rows={3} value={question[key]} onChange={(event) => editQuestion(index, { [key]: event.target.value })} className="field" /></Field>)}
              </div>
            </fieldset>
          ))}
        </div>
      </Card>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2"><Button type="submit" busy={busy}>{job ? 'Save changes' : 'Create job'}</Button><Button variant="secondary" onClick={() => navigate('/app/jobs')}>Cancel</Button></div>
    </form>
  );
}

export function JobEditor({ id }: { id: string }) {
  const { data, error, reload } = useApi<{ job: StaffJob }>(id === 'new' ? null : `/jobs/${id}`);
  if (id === 'new') return <JobForm key="new" job={null} />;
  return data ? <JobForm key={id} job={data.job} /> : <Loading error={error} onRetry={reload} />;
}

/** HR adds a CV that arrived by email or at an event. */
export function Intake() {
  const { data, error, reload } = useApi<{ jobs: StaffJob[] }>('/jobs');
  const [jobId, setJobId] = useState('');
  const [round, setRound] = useState(0);
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const open = data.jobs.filter((job) => job.status === 'open');
  const job = open.find((entry) => entry.id === jobId) ?? open[0];
  if (!job) return <EmptyState icon={Briefcase} title="No open roles"><p>Publish a job before adding CVs.</p><Button onClick={() => navigate('/app/jobs')}>Go to jobs</Button></EmptyState>;
  return (
    <div>
      <PageHeader title="Add a CV" description="For CVs received outside the careers page. Identity is separated and encrypted as soon as you save." />
      <div className="max-w-md mb-5"><Field label="Role"><select value={job.id} onChange={(event) => setJobId(event.target.value)} className="field">{open.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}</select></Field></div>
      <ApplicationForm key={`${job.id}-${round}`} byHr job={job} onSubmitted={({ blindCode }) => { notify(`Added as ${blindCode}.`); setRound(round + 1); window.scrollTo({ top: 0 }); }} />
    </div>
  );
}

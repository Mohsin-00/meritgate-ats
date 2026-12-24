import { CheckCircle2, CircleAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '../lib/useApi.ts';
import type { PublicJob } from '../types/ats.ts';
import { RadialGauge } from '../ui/charts.tsx';
import { CvInput } from '../ui/CvInput.tsx';
import { Badge, Card, Field, PageHeader } from '../ui/kit.tsx';
import { checkResume } from '../utils/resumeCheck.ts';

export function ResumeChecker() {
  const { data } = useApi<{ jobs: PublicJob[] }>('/public/jobs');
  const [jobId, setJobId] = useState('');
  const [text, setText] = useState('');
  const job = data?.jobs.find((entry) => entry.id === jobId);
  const result = text ? checkResume(text, job?.requiredSkills) : null;
  const verdict = !result ? '' : result.score >= 80 ? 'Strong: easy for software and people to read' : result.score >= 55 ? 'Good start: a few fixes will help' : 'Needs work: start with the biggest gaps';

  return (
    <div>
      <PageHeader title="ATS resume checker" description="See how screening software reads your resume and what to fix first." />
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        <Card>
          <div className="space-y-4">
            <Field label="Compare with a role (optional)">
              <select value={jobId} onChange={(event) => setJobId(event.target.value)} className="field">
                <option value="">General check</option>
                {data?.jobs.map((entry) => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
              </select>
            </Field>
            <CvInput submitLabel="Check my resume" onText={setText} />
            <p className="flex gap-2 text-xs text-muted"><ShieldCheck className="w-4 h-4 text-brand shrink-0" aria-hidden />The score is calculated in your browser. Your resume is not saved and employers do not see this result.</p>
          </div>
        </Card>
        {result ? (
          <Card>
            <div className="flex items-center gap-5" aria-live="polite">
              <RadialGauge value={result.score} text={String(result.score)} size={92} label="Resume score out of 100" />
              <div>
                <h2 className="font-display text-lg font-bold text-ink">{verdict}</h2>
                <p className="text-sm text-muted mt-1">{result.wordCount} words{job ? ` · compared with ${job.title}` : ''}</p>
              </div>
            </div>
            {result.match && (
              <div className="flex flex-wrap gap-1.5 mt-5">
                {result.match.matched.map((skill) => <Badge key={skill} tone="brand">✓ {skill}</Badge>)}
                {result.match.missing.map((skill) => <Badge key={skill} tone="warn">Missing: {skill}</Badge>)}
              </div>
            )}
            <ul className="mt-5 divide-y divide-line-soft">
              {[...result.items].sort((a, b) => (b.points - b.earned) - (a.points - a.earned)).map((item) => (
                <li key={item.id} className="py-3 flex gap-3">
                  {item.advice ? <CircleAlert className="w-4.5 h-4.5 text-warn shrink-0 mt-0.5" aria-hidden /> : <CheckCircle2 className="w-4.5 h-4.5 text-brand shrink-0 mt-0.5" aria-hidden />}
                  <div className="flex-1 min-w-0">
                    <p className="flex justify-between gap-3 text-sm font-semibold text-ink"><span>{item.label}</span><span className="tabular-nums text-muted font-medium">{item.earned}/{item.points}</span></p>
                    {item.advice && <p className="text-sm text-soft mt-0.5">{item.advice}</p>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card title="What gets checked">
            <ul className="space-y-2.5 text-sm text-soft list-disc pl-5">
              <li>Skills that match the role you pick</li>
              <li>Headings software can recognise</li>
              <li>Achievements backed by numbers</li>
              <li>Contact details, length and readable text</li>
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}

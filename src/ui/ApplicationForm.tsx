import { EyeOff, History, Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import { splitList } from '../lib/format.ts';
import { SOURCES } from '../shared/workflow.ts';
import type { ApplicantIdentity, CandidateApplication } from '../types/ats.ts';
import { computeSkillMatch } from '../utils/atsLogic.ts';
import { parseAndRedactCv } from '../utils/cvProcessor.ts';
import { RadialGauge } from './charts.tsx';
import { CvInput } from './CvInput.tsx';
import { Alert, Badge, Button, Card, Field, useAction } from './kit.tsx';

const sampleCv = (skills: string[]): string =>
  [
    'Name: Bilal Raza', 'Email: bilal.raza@example.com', 'Phone: +92-300-5550188', '', 'Education', 'BS Software Engineering, Example University (2022)', '',
    'Experience', '4 years of experience building production services', '- Reduced API latency by 38% for 12,000 users',
    '- Automated release checks across 6 services', '', `Skills: ${[...skills.slice(0, 4), 'Docker'].join(', ')}`,
  ].join('\n');

/** Used by candidates applying for themselves and by HR adding a CV received elsewhere. */
export function ApplicationForm({ job, identity, byHr, previous, onSubmitted }: {
  job: { id: string; title: string; requiredSkills: string[]; minYears: number };
  identity?: ApplicantIdentity; byHr?: boolean; previous?: CandidateApplication; onSubmitted: (result: { id: string; blindCode: string }) => void;
}) {
  const [who, setWho] = useState<ApplicantIdentity>(identity ?? { fullName: '', email: '', phone: '', university: '', graduationYear: '' });
  const [profile, setProfile] = useState({ years: '', skills: '', education: '', work: '', answer: '', source: 'Careers page' });
  const [preview, setPreview] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const { busy, error, fields, run } = useAction();
  const skills = splitList(profile.skills, ',');
  const match = computeSkillMatch(job.requiredSkills, skills);

  const readCv = (text: string) => {
    const parsed = parseAndRedactCv(text, job.requiredSkills);
    const found = parsed.extractedPii;
    setWho((current) => ({
      fullName: found.fullName || current.fullName, email: found.email || current.email, phone: found.phone || current.phone,
      university: found.university || current.university, graduationYear: found.graduationYear || current.graduationYear,
    }));
    setProfile((current) => ({
      ...current, years: String(parsed.extractedProfile.yearsExperience), skills: parsed.extractedProfile.skills.join(', '),
      education: parsed.extractedProfile.educationSummary, work: parsed.extractedProfile.workSummary,
    }));
    setPreview(parsed.redactedCvText);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      onSubmitted(await api('POST', '/applications', {
        jobId: job.id, yearsExperience: Number(profile.years), skills, educationSummary: profile.education, workSummary: profile.work,
        screeningAnswers: [profile.answer].filter((answer) => answer.trim()), source: profile.source, identity: who,
      }));
    });
  };
  const whoInput = (key: keyof ApplicantIdentity, extra: { type?: string; autoComplete?: string; inputMode?: 'numeric' | 'tel' } = {}) => (
    <input required value={who[key]} onChange={(event) => setWho({ ...who, [key]: event.target.value })} className="field" {...extra} />
  );
  return (
    <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[3fr_2fr] items-start">
      <div className="space-y-5">
        <Card title="1. Start with a CV" description="Optional. We fill in the form for you to check.">
          <CvInput submitLabel="Fill in the form" onText={readCv} sample={byHr ? sampleCv(job.requiredSkills) : undefined} />
          {previous && (
            <div className="border-t border-line-soft mt-4 pt-4">
              <Button size="sm" variant="secondary" icon={History} onClick={() => { setProfile({ ...profile, years: String(previous.yearsExperience), skills: previous.skills.join(', '), education: previous.educationSummary, work: previous.workSummary }); setPreview(null); }}>Reuse my {previous.jobTitle} application</Button>
            </div>
          )}
        </Card>
        <Card title="2. Identity" description="Encrypted and hidden from reviewers until scoring is complete." actions={<Badge tone="brand"><Lock className="w-3 h-3" aria-hidden />Private</Badge>}>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Full name" error={fields['identity.fullName']}>{whoInput('fullName', { autoComplete: byHr ? 'off' : 'name' })}</Field>
            <Field label="Email" error={fields['identity.email']}>{whoInput('email', { type: 'email', autoComplete: byHr ? 'off' : 'email' })}</Field>
            <Field label="Phone" error={fields['identity.phone']}>{whoInput('phone', { inputMode: 'tel', autoComplete: byHr ? 'off' : 'tel' })}</Field>
            <Field label="Institution" error={fields['identity.university']}>{whoInput('university')}</Field>
            <Field label="Graduation year" error={fields['identity.graduationYear']}>{whoInput('graduationYear', { inputMode: 'numeric' })}</Field>
          </div>
        </Card>
        <Card title="3. What reviewers see" description="Names, contacts and schools are also removed from this text automatically.">
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Qualification" error={fields.educationSummary}><input required value={profile.education} onChange={(event) => setProfile({ ...profile, education: event.target.value })} placeholder="BS Computer Science" className="field" /></Field>
              <Field label="Years of experience" error={fields.yearsExperience} hint={job.minYears ? `This role asks for ${job.minYears}+` : undefined}><input required type="number" min={0} max={50} step={1} value={profile.years} onChange={(event) => setProfile({ ...profile, years: event.target.value })} className="field" /></Field>
            </div>
            <Field label="Skills" error={fields.skills} hint="Separate with commas"><input required value={profile.skills} onChange={(event) => setProfile({ ...profile, skills: event.target.value })} className="field" /></Field>
            <Field label="Work and project evidence" error={fields.workSummary} hint={`${profile.work.length} / 2000`}><textarea required rows={6} minLength={20} maxLength={2000} value={profile.work} onChange={(event) => setProfile({ ...profile, work: event.target.value })} className="field" /></Field>
            {!byHr && <Field label="Why does this role suit you? (optional)"><textarea rows={3} maxLength={1000} value={profile.answer} onChange={(event) => setProfile({ ...profile, answer: event.target.value })} className="field" /></Field>}
            <Field label={byHr ? 'Where did this CV come from?' : 'How did you hear about us?'}>
              <select value={profile.source} onChange={(event) => setProfile({ ...profile, source: event.target.value })} className="field">{SOURCES.map((source) => <option key={source}>{source}</option>)}</select>
            </Field>
          </div>
        </Card>
        {error && <Alert>{error}</Alert>}
        <label className="flex gap-2.5 text-sm text-soft">
          <input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-emerald-700" />
          {byHr ? 'The candidate knows their details are being processed for this role.' : 'I agree to my details being processed for this application. I can withdraw or delete them at any time.'}
        </label>
        <Button type="submit" busy={busy}>{byHr ? 'Add to blind review' : 'Submit application'}</Button>
      </div>
      <div className="space-y-5 lg:sticky lg:top-20">
        <Card title="Skill match">
          <div className="flex items-center gap-4">
            <RadialGauge value={match.score} text={`${match.score}%`} size={72} label="Skill match" />
            <p className="text-sm text-soft">Advisory only. Nobody is rejected automatically because of this number.</p>
          </div>
          <div className="flex flex-wrap gap-1.5 mt-4">
            {match.matched.map((skill) => <Badge key={skill} tone="brand">✓ {skill}</Badge>)}
            {match.missing.map((skill) => <Badge key={skill}>{skill}</Badge>)}
          </div>
        </Card>
        {preview && (
          <Card title={<span className="inline-flex items-center gap-2"><EyeOff className="w-4 h-4 text-brand" aria-hidden />Blinded preview</span>} description="Your CV with identifying details removed.">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-soft max-h-96 overflow-y-auto">{preview}</pre>
          </Card>
        )}
      </div>
    </form>
  );
}

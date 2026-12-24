import { ArrowLeft, ClipboardCheck, EyeOff } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { Link, navigate } from '../lib/router.tsx';
import { useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import type { BiasAlert, CandidateApplication, Interview, InterviewScorecard, JobRequisition, Recommendation } from '../types/ats.ts';
import { RadialGauge, ScoreMatrix } from '../ui/charts.tsx';
import { Alert, Badge, Button, Card, EmptyState, Field, Loading, PageHeader, useAction, useToast } from '../ui/kit.tsx';
import { calculateBarsAverage, sanitizeEducationForBlindView } from '../utils/atsLogic.ts';
import { RECOMMENDATIONS } from './CandidateDossier.tsx';

export function ScoringQueue() {
  const user = useUser();
  const { data, error, reload } = useApi<{ interviews: Interview[] }>('/interviews');
  if (!data) return <Loading error={error} onRetry={reload} />;
  // One row per candidate, for interviews this person sits on.
  const mine = [...new Map(
    data.interviews
      .filter((item) => item.status === 'scheduled' && ['interview_panel', 'calibration'].includes(item.stage) && item.panelists.some((panelist) => panelist.id === user.id))
      .reverse()
      .map((item) => [item.applicationId, item]),
  ).values()].reverse();
  const submitted = (item: Interview) => item.panelists.find((panelist) => panelist.id === user.id)?.submitted;
  const ordered = [...mine.filter((item) => !submitted(item)), ...mine.filter(submitted)];
  return (
    <div>
      <PageHeader title="My scoring" description="Ask the same questions in the same order, then score what you heard. Other ratings stay sealed until you submit." />
      {ordered.length === 0 ? <EmptyState icon={ClipboardCheck} title="You have no candidates to score"><p>HR adds you to an interview panel when one is scheduled.</p></EmptyState> : (
        <ul className="space-y-3">
          {ordered.map((item) => {
            const started = Date.parse(item.startsAt) <= Date.now();
            return (
              <li key={item.applicationId} className="bg-surface border border-line rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="flex items-center gap-2.5"><span className="font-mono font-bold text-ink">{item.blindCode}</span><Badge tone={submitted(item) ? 'brand' : started ? 'warn' : 'info'}>{submitted(item) ? 'Scored' : started ? 'Needs your score' : 'Upcoming'}</Badge></p>
                  <p className="text-sm text-soft">{item.jobTitle} · {formatDateTime(item.startsAt)}</p>
                </div>
                <Button variant={!submitted(item) && started ? 'primary' : 'secondary'} onClick={() => navigate(`/app/scoring/${item.applicationId}`)}>{submitted(item) ? 'View scores' : started ? 'Score now' : 'Prepare'}</Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface PanelView {
  application: CandidateApplication;
  job: JobRequisition;
  interviews: Interview[];
  scorecards: InterviewScorecard[];
  scorecardsSealed: boolean;
  biasAlerts: BiasAlert[];
}
interface Draft {
  ratings: Record<string, { score: number; note: string }>;
  recommendation: Recommendation | '';
}
const EMPTY: Draft = { ratings: {}, recommendation: '' };

function readDraft(key: string): Draft {
  try {
    return { ...EMPTY, ...(JSON.parse(sessionStorage.getItem(key) ?? '{}') as Partial<Draft>) };
  } catch {
    return EMPTY;
  }
}

export function ScoreCandidate({ id }: { id: string }) {
  const user = useUser();
  const { data, error, reload } = useApi<PanelView>(`/applications/${id}`);
  const draftKey = `score:${user.id}:${id}`;
  const [draft, setDraft] = useState<Draft>(() => readDraft(draftKey));
  const action = useAction();
  const notify = useToast();
  useEffect(() => sessionStorage.setItem(draftKey, JSON.stringify(draft)), [draft, draftKey]);
  if (!data) return <Loading error={error} onRetry={reload} />;

  const { application: app, job } = data;
  const mine = data.scorecards.find((card) => card.panelistUid === user.id);
  const starts = data.interviews.filter((item) => item.status === 'scheduled' && item.panelists.some((panelist) => panelist.id === user.id)).map((item) => item.startsAt).sort()[0];
  const started = starts !== undefined && Date.parse(starts) <= Date.now();
  const scored = job.interviewQuestions.filter((question) => draft.ratings[question.id]?.score);
  const average = calculateBarsAverage(scored.map((question) => ({ score: draft.ratings[question.id].score })));
  const rate = (questionId: string, patch: Partial<{ score: number; note: string }>) =>
    setDraft((current) => ({ ...current, ratings: { ...current.ratings, [questionId]: { ...(current.ratings[questionId] ?? { score: 0, note: '' }), ...patch } } }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await api('POST', `/applications/${id}/scorecards`, {
        ratings: job.interviewQuestions.map((question) => ({ questionId: question.id, score: draft.ratings[question.id]?.score ?? 0, evidenceNote: draft.ratings[question.id]?.note ?? '' })),
        recommendation: draft.recommendation || undefined,
      });
      sessionStorage.removeItem(draftKey);
      notify('Scorecard submitted.');
      await reload();
    });
  };
  return (
    <div className="space-y-5 max-w-4xl">
      <Link to={user.role === 'panelist' ? '/app' : '/app/scoring'} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="w-4 h-4" aria-hidden />My scoring</Link>
      <PageHeader title={<span className="font-mono">{app.blindCode}</span>} description={`${app.jobTitle}${starts ? ` · ${formatDateTime(starts)}` : ''}`} actions={<Badge tone="brand"><EyeOff className="w-3 h-3" aria-hidden />Identity hidden</Badge>} />
      <Card title="Background">
        <p className="text-sm text-soft leading-relaxed whitespace-pre-wrap">{app.workSummary}</p>
        <p className="text-sm text-soft mt-3">{sanitizeEducationForBlindView(app.educationSummary)} · {app.yearsExperience} years of experience</p>
        <div className="flex flex-wrap gap-1.5 mt-3">{app.skills.map((skill) => <Badge key={skill}>{skill}</Badge>)}</div>
      </Card>

      {mine ? (
        <Card title="Panel scores" description={data.scorecards.length > 1 ? 'Unsealed because you have submitted yours.' : 'Other panelists have not submitted yet.'}>
          {data.biasAlerts.map((alert) => <div key={alert.title} className="mb-3"><Alert tone="warn"><strong>{alert.title}.</strong> {alert.detail}</Alert></div>)}
          <ScoreMatrix questions={job.interviewQuestions} scorecards={data.scorecards} />
          <p className="text-sm text-soft mt-4">Your recommendation: <strong className="text-ink">{RECOMMENDATIONS[mine.recommendation]}</strong></p>
        </Card>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          {!started && <Alert tone="info">{starts ? 'You can prepare with this script now. Scoring opens when the interview starts.' : 'You are not on this interview panel.'}</Alert>}
          {job.interviewQuestions.map((question, index) => {
            const current = draft.ratings[question.id];
            return (
              <Card key={question.id} title={`${index + 1}. ${question.category}`}>
                <p className="text-ink leading-relaxed">{question.prompt}</p>
                <dl className="grid md:grid-cols-3 gap-3 mt-4 text-xs text-soft">
                  {[[1, question.anchor1], [3, question.anchor3], [5, question.anchor5]].map(([score, anchor]) => <div key={score} className="bg-sunken rounded-xl p-3"><dt className="font-mono font-bold text-ink">{score}</dt><dd className="mt-1">{String(anchor).replace(/^\d \([^)]*\):\s*/, '')}</dd></div>)}
                </dl>
                {started && (
                  <div className="mt-4 space-y-4">
                    <fieldset>
                      <legend className="text-xs font-semibold text-soft mb-2">Score</legend>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map((score) => (
                          <label key={score} className={`w-11 h-11 rounded-xl border flex items-center justify-center font-mono font-bold cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-mark ${current?.score === score ? 'bg-emerald-700 border-emerald-700 text-white' : 'border-line text-soft hover:border-mark'}`}>
                            <input type="radio" required name={question.id} className="sr-only" checked={current?.score === score} onChange={() => rate(question.id, { score })} />{score}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <Field label="What did the candidate say or do?" hint="Evidence, not impressions. At least 8 characters."><textarea required minLength={8} maxLength={1000} rows={2} value={current?.note ?? ''} onChange={(event) => rate(question.id, { note: event.target.value })} className="field" /></Field>
                  </div>
                )}
              </Card>
            );
          })}
          {started && (
            <Card>
              <div className="flex flex-wrap items-end gap-5">
                <RadialGauge value={average} max={5} text={average ? average.toFixed(1) : '—'} size={68} label="Your average so far" />
                <Field label="Overall recommendation" className="flex-1 min-w-52"><select required value={draft.recommendation} onChange={(event) => setDraft({ ...draft, recommendation: event.target.value as Recommendation })} className="field"><option value="">Choose…</option>{Object.entries(RECOMMENDATIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
                <Button type="submit" busy={action.busy}>Submit scorecard</Button>
              </div>
              <p className="text-xs text-muted mt-4">{scored.length} of {job.interviewQuestions.length} scored. Your draft is kept in this tab until you submit. Scorecards cannot be edited afterwards.</p>
              {action.error && <div className="mt-4"><Alert>{action.error}</Alert></div>}
            </Card>
          )}
        </form>
      )}
    </div>
  );
}

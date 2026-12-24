import { ArrowLeft, CalendarPlus, EyeOff, Lock, Printer, Star, StickyNote, TriangleAlert, Unlock, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { formatDate, formatDateTime } from '../lib/format.ts';
import { Link } from '../lib/router.tsx';
import { useApi } from '../lib/useApi.ts';
import { HR_TRANSITIONS, STAGE_LABELS } from '../shared/workflow.ts';
import type {
  AppMessage, AppNote, ApplicantIdentity, ApplicationStage, BiasAlert, Interview, InterviewScorecard, JobRequisition, Offer, OnboardingTask, StaffApplication, TimelineEvent,
} from '../types/ats.ts';
import { RadialGauge, ScoreMatrix } from '../ui/charts.tsx';
import { InterviewModal, OfferModal, StageModal } from '../ui/hiringDialogs.tsx';
import { Alert, Badge, Button, Card, ConfirmModal, EmptyState, Field, IconButton, Loading, Modal, ModalActions, StageBadge, Tabs, useAction, useToast } from '../ui/kit.tsx';
import { OnboardingCard } from '../ui/lifecycle.tsx';
import { InterviewItem, MessageThread, Timeline } from '../ui/threads.tsx';
import type { SkillMatchResult } from '../utils/atsLogic.ts';

export interface Dossier {
  application: StaffApplication;
  job: JobRequisition;
  interviews: Interview[];
  scorecards: InterviewScorecard[];
  scorecardsSealed: boolean;
  scorecardCount: number;
  biasAlerts: BiasAlert[];
  match: SkillMatchResult;
  feedback: string;
  offers: Offer[];
  messages: AppMessage[];
  notes: AppNote[];
  timeline: TimelineEvent[];
  identityStatus: 'locked' | 'available' | 'erased';
  minScorecards: number;
  onboarding: OnboardingTask[];
}

export const RECOMMENDATIONS = { strong_hire: 'Strong hire', hire: 'Hire', hold: 'Hold', no_hire: 'No hire' };
type Tab = 'overview' | 'scores' | 'interviews' | 'messages' | 'notes' | 'timeline';
type Dialog = { kind: 'stage'; to: ApplicationStage } | { kind: 'interview'; existing?: Interview } | { kind: 'cancel'; interview: Interview } | { kind: 'offer' } | { kind: 'reveal' } | { kind: 'withdrawOffer'; offer: Offer } | { kind: 'recordAnswer'; offer: Offer; accept: boolean };

function RevealModal({ id, code, onRevealed, onClose }: { id: string; code: string; onRevealed: (identity: ApplicantIdentity) => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  return (
    <Modal title={`Reveal the identity of ${code}`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { onRevealed((await api<{ identity: ApplicantIdentity }>('POST', `/applications/${id}/reveal`, { reason })).identity); onClose(); }); }}>
        {error && <Alert>{error}</Alert>}
        <p className="text-sm text-soft">Your name, the time and this reason are written to the audit log.</p>
        <Field label="Why do you need it?"><textarea autoFocus required minLength={10} maxLength={300} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="field" /></Field>
        <ModalActions><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Reveal identity</Button></ModalActions>
      </form>
    </Modal>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div><dt className="text-xs text-muted">{label}</dt><dd className="text-sm font-medium text-ink mt-0.5 break-words">{children}</dd></div>;

export function CandidateDossier({ id }: { id: string }) {
  const { data, error, reload } = useApi<Dossier>(`/applications/${id}`);
  const [tab, setTab] = useState<Tab>('overview');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [identity, setIdentity] = useState<ApplicantIdentity | null>(null);
  const [note, setNote] = useState('');
  const [tag, setTag] = useState('');
  const noteAction = useAction();
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { application: app, job, scorecards } = data;
  const close = () => setDialog(null);
  const done = (message: string) => { notify(message); void reload(); };
  const attempt = (work: () => Promise<unknown>) => work().then(reload).catch((err: unknown) => notify(messageOf(err), 'error'));
  const transitions = HR_TRANSITIONS[app.stage];
  const canSchedule = ['interview_panel', 'calibration'].includes(app.stage);
  const pendingOffer = data.offers.find((offer) => offer.status === 'pending');
  const scoresShort = data.scorecardCount < data.minScorecards;

  return (
    <div className="space-y-5">
      <Link to="/app/candidates" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink no-print"><ArrowLeft className="w-4 h-4" aria-hidden />All candidates</Link>
      <Card>
        <div className="flex flex-wrap items-center gap-5">
          <RadialGauge value={app.skillMatchScore} text={`${app.skillMatchScore}%`} size={68} label="Skill match" />
          <div className="flex-1 min-w-52">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-xl font-bold text-ink">{app.blindCode}</h1><StageBadge stage={app.stage} />
              <IconButton label={app.starred ? 'Remove from shortlist' : 'Add to shortlist'} icon={Star} aria-pressed={app.starred} onClick={() => attempt(() => api('PATCH', `/applications/${id}`, { starred: !app.starred }))} className={`no-print ${app.starred ? 'text-amber-500! [&_svg]:fill-current' : ''}`} />
            </div>
            <p className="text-sm text-soft">{app.jobTitle} · {app.yearsExperience} years · applied {formatDate(app.createdAt)}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <IconButton label="Print dossier" icon={Printer} onClick={() => window.print()} />
            {canSchedule && <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => setDialog({ kind: 'interview' })}>Schedule interview</Button>}
            {transitions.filter((to) => to !== 'rejected').map((to) => <Button key={to} size="sm" variant={to === 'interview_panel' && app.stage === 'blind_review' ? 'primary' : 'secondary'} onClick={() => setDialog({ kind: 'stage', to })}>{app.stage === 'rejected' ? 'Reopen' : `Move to ${STAGE_LABELS[to]}`}</Button>)}
            {app.stage === 'calibration' && <Button size="sm" disabled={scoresShort} title={scoresShort ? `Needs ${data.minScorecards} scorecards` : undefined} onClick={() => setDialog({ kind: 'offer' })}>Make an offer</Button>}
            {transitions.includes('rejected') && <Button size="sm" variant="danger" onClick={() => setDialog({ kind: 'stage', to: 'rejected' })}>Decline</Button>}
          </div>
        </div>
      </Card>

      {pendingOffer && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Offer of <strong>{pendingOffer.salary}</strong> is waiting for an answer by {formatDate(pendingOffer.expiresAt)}.</span>
            <span className="flex flex-wrap gap-2 no-print">
              {!app.hasAccount && <><Button size="sm" onClick={() => setDialog({ kind: 'recordAnswer', offer: pendingOffer, accept: true })}>Record acceptance</Button><Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'recordAnswer', offer: pendingOffer, accept: false })}>Record decline</Button></>}
              <Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'withdrawOffer', offer: pendingOffer })}>Withdraw offer</Button>
            </span>
          </div>
        </Alert>
      )}
      {app.belowMinYears && <Alert tone="warn">Below the {job.minYears} years this role asks for. Advisory only: weigh it against the evidence.</Alert>}

      <Tabs
        label="Candidate sections" active={tab} onChange={setTab}
        items={[{ key: 'overview', label: 'Overview' }, { key: 'scores', label: 'Panel scores', count: data.scorecardCount }, { key: 'interviews', label: 'Interviews', count: data.interviews.length }, { key: 'messages', label: 'Messages', count: data.messages.length }, { key: 'notes', label: 'Notes', count: data.notes.length }, { key: 'timeline', label: 'Timeline' }]}
      />

      {tab === 'overview' && (
        <div className="stagger grid gap-5 lg:grid-cols-[2fr_1fr] items-start">
          <div className="space-y-5">
            <Card title="Evidence" description="Identifying details were removed automatically.">
              <p className="text-sm text-soft leading-relaxed whitespace-pre-wrap">{app.workSummary}</p>
              {app.screeningAnswers.map((answer) => <blockquote key={answer} className="mt-4 border-l-2 border-mark pl-4 text-sm text-soft">{answer}</blockquote>)}
              <dl className="grid sm:grid-cols-2 gap-4 mt-5 pt-5 border-t border-line-soft"><Fact label="Qualification">{app.educationSummary}</Fact><Fact label="Source">{app.source}</Fact></dl>
            </Card>
            <Card title="Skills">
              <div className="flex flex-wrap gap-1.5">
                {data.match.matched.map((skill) => <Badge key={skill} tone="brand">✓ {skill}</Badge>)}
                {data.match.missing.map((skill) => <Badge key={skill} tone="warn">Missing: {skill}</Badge>)}
              </div>
              <p className="text-xs text-muted mt-4">Listed by the candidate: {app.skills.join(', ')}</p>
            </Card>
            {app.finalDecisionNote && <Card title="Decision" description={`By ${app.decidedBy}`}><p className="text-sm text-soft">{app.finalDecisionNote}</p>{data.feedback && <p className="text-sm text-soft mt-3"><strong className="text-ink">Shared with the candidate:</strong> {data.feedback}</p>}</Card>}
          </div>
          <div className="space-y-5">
            {app.stage === 'hired' && <OnboardingCard applicationId={id} tasks={data.onboarding} editable onChange={reload} />}
            <Card title={<span className="inline-flex items-center gap-2">{identity ? <Unlock className="w-4 h-4 text-warn" aria-hidden /> : <Lock className="w-4 h-4 text-brand" aria-hidden />}Identity</span>} className={identity ? 'no-print' : ''}>
              {identity ? (
                <div className="space-y-4">
                  <dl className="space-y-3"><Fact label="Name">{identity.fullName}</Fact><Fact label="Email">{identity.email}</Fact><Fact label="Phone">{identity.phone}</Fact><Fact label="Institution">{identity.university}, {identity.graduationYear}</Fact></dl>
                  <Button size="sm" variant="secondary" icon={EyeOff} onClick={() => setIdentity(null)}>Hide again</Button>
                </div>
              ) : data.identityStatus === 'available' ? (
                <><p className="text-sm text-soft mb-4">Hidden. Opening it needs a reason and is logged.</p><Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'reveal' })}>Reveal identity</Button></>
              ) : <p className="text-sm text-soft">{data.identityStatus === 'erased' ? 'Erased under your privacy rules or at the candidate’s request.' : 'Locked until this candidate reaches calibration, so review stays blind.'}</p>}
            </Card>
            <Card title="Tags" className="no-print">
              <div className="flex flex-wrap gap-1.5 mb-3">
                {app.tags.map((entry) => <Badge key={entry}>{entry}<button type="button" aria-label={`Remove tag ${entry}`} onClick={() => attempt(() => api('PATCH', `/applications/${id}`, { tags: app.tags.filter((other) => other !== entry) }))}><X className="w-3 h-3" aria-hidden /></button></Badge>)}
              </div>
              <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (tag.trim()) void attempt(() => api('PATCH', `/applications/${id}`, { tags: [...app.tags, tag.trim()] })); setTag(''); }}>
                <input aria-label="New tag" maxLength={24} value={tag} onChange={(event) => setTag(event.target.value)} placeholder="Add a tag" className="field" /><Button type="submit" variant="secondary">Add</Button>
              </form>
            </Card>
          </div>
        </div>
      )}

      {tab === 'scores' && (
        <div className="space-y-5">
          {data.scorecardsSealed && <Alert tone="info">You are on this panel, so other scores stay sealed until you <Link to={`/app/scoring/${id}`} className="font-semibold underline">submit yours</Link>.</Alert>}
          {data.biasAlerts.map((alert) => <Alert key={alert.title} tone={alert.severity === 'critical' ? 'danger' : 'warn'}><p className="font-semibold flex items-center gap-2"><TriangleAlert className="w-4 h-4" aria-hidden />{alert.title}</p><p className="mt-1">{alert.detail}</p></Alert>)}
          {scorecards.length === 0 ? <EmptyState icon={Lock} title={data.scorecardsSealed ? 'Scores are sealed' : 'No scorecards yet'}><p>Panelists score independently after the interview.</p></EmptyState> : (
            <>
              <Card title="Scores by question" description="A spread of 2 or more is worth discussing before you decide."><ScoreMatrix questions={job.interviewQuestions} scorecards={scorecards} /></Card>
              {scorecards.map((card) => (
                <Card key={card.id} title={card.panelistName} description={`${card.panelistRole} · ${formatDateTime(card.submittedAt)}`} actions={<Badge tone={card.recommendation.includes('no_') ? 'danger' : card.recommendation === 'hold' ? 'warn' : 'brand'}>{RECOMMENDATIONS[card.recommendation]}</Badge>}>
                  <ul className="space-y-4">
                    {card.ratings.map((rating) => <li key={rating.questionId} className="text-sm"><p className="font-medium text-ink"><span className="font-mono font-bold mr-2">{rating.score}/5</span>{job.interviewQuestions.find((question) => question.id === rating.questionId)?.prompt}</p><p className="text-soft mt-1">{rating.evidenceNote}</p></li>)}
                  </ul>
                </Card>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'interviews' && (
        <Card title="Interviews" actions={canSchedule && <Button size="sm" onClick={() => setDialog({ kind: 'interview' })}>Schedule</Button>}>
          {data.interviews.length === 0 ? <p className="text-sm text-muted">No interviews yet.{app.stage === 'blind_review' && ' Move the candidate to the interview stage first.'}</p> : (
            <div className="divide-y divide-line-soft -my-4">
              {data.interviews.map((item) => (
                <InterviewItem key={item.id} interview={item} showScores>
                  {canSchedule && item.status === 'scheduled' && !item.panelists.some((panelist) => panelist.submitted) && <><Button size="sm" variant="secondary" onClick={() => setDialog({ kind: 'interview', existing: item })}>Reschedule</Button><Button size="sm" variant="ghost" onClick={() => setDialog({ kind: 'cancel', interview: item })}>Cancel</Button></>}
                </InterviewItem>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === 'messages' && <Card title="Messages">{app.hasAccount ? <MessageThread applicationId={id} jobTitle={app.jobTitle} messages={data.messages} viewer="hr" onSent={reload} /> : <p className="text-sm text-muted">This candidate has no portal account. Contact them by phone or email instead.</p>}</Card>}

      {tab === 'notes' && (
        <Card title="Internal notes" description="Visible to HR only.">
          <form className="flex gap-2 items-end mb-5" onSubmit={(event) => { event.preventDefault(); void noteAction.run(async () => { await api('POST', `/applications/${id}/notes`, { body: note }); setNote(''); await reload(); }); }}>
            <textarea required rows={2} maxLength={2000} aria-label="New note" placeholder="Add a note about the evidence" value={note} onChange={(event) => setNote(event.target.value)} className="field" /><Button type="submit" busy={noteAction.busy}>Add</Button>
          </form>
          {noteAction.error && <Alert>{noteAction.error}</Alert>}
          {data.notes.length === 0 ? <EmptyState icon={StickyNote} title="No notes yet" /> : (
            <ul className="divide-y divide-line-soft">{data.notes.map((entry) => <li key={entry.id} className="py-3 text-sm"><p className="text-ink whitespace-pre-wrap">{entry.body}</p><p className="text-xs text-muted mt-1">{entry.author} · {formatDateTime(entry.createdAt)}{entry.mine && <> · <button type="button" className="underline" onClick={() => attempt(() => api('DELETE', `/applications/${id}/notes/${entry.id}`))}>Delete</button></>}</p></li>)}</ul>
          )}
        </Card>
      )}
      {tab === 'timeline' && <Card title="Timeline"><Timeline events={data.timeline} labels={STAGE_LABELS} /></Card>}

      {dialog?.kind === 'stage' && <StageModal ids={[id]} label={app.blindCode} from={[app.stage]} to={dialog.to} onDone={done} onClose={close} />}
      {dialog?.kind === 'interview' && <InterviewModal applicationId={id} label={app.blindCode} existing={dialog.existing} onDone={done} onClose={close} />}
      {dialog?.kind === 'offer' && <OfferModal applicationId={id} label={app.blindCode} onDone={done} onClose={close} />}
      {dialog?.kind === 'reveal' && <RevealModal id={id} code={app.blindCode} onRevealed={setIdentity} onClose={close} />}
      {dialog?.kind === 'cancel' && <ConfirmModal title="Cancel this interview?" body={<p>The panel and the candidate will be notified.</p>} confirmLabel="Cancel interview" danger onClose={close} onConfirm={async () => { await api('POST', `/interviews/${dialog.interview.id}/cancel`); done('Interview cancelled.'); }} />}
      {dialog?.kind === 'withdrawOffer' && <ConfirmModal title="Withdraw this offer?" body={<p>{app.blindCode} returns to calibration and is notified.</p>} confirmLabel="Withdraw offer" danger onClose={close} onConfirm={async () => { await api('POST', `/offers/${dialog.offer.id}/withdraw`); done('Offer withdrawn.'); }} />}
      {dialog?.kind === 'recordAnswer' && <ConfirmModal title={dialog.accept ? 'Record that the offer was accepted?' : 'Record that the offer was declined?'} body={<p>This closes the application and cannot be changed.</p>} confirmLabel="Record answer" danger={!dialog.accept} onClose={close} onConfirm={async () => { await api('POST', `/offers/${dialog.offer.id}/respond`, { accept: dialog.accept }); done('Answer recorded.'); }} />}
    </div>
  );
}

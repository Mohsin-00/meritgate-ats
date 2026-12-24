import { CheckCircle2, Circle, ListPlus, Star, X } from 'lucide-react';
import { useState } from 'react';
import { api, messageOf } from '../lib/api.ts';
import type { Interview, OnboardingTask } from '../types/ats.ts';
import { Alert, Button, Card, Field, IconButton, Modal, ModalActions, useAction, useToast } from './kit.tsx';

/** Lets the candidate confirm an interview or suggest another time. */
export function InterviewAnswer({ interview, onDone }: { interview: Interview; onDone: () => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const { busy, error, fields, run } = useAction();
  const notify = useToast();
  if (interview.status !== 'scheduled' || Date.parse(interview.startsAt) < Date.now()) return null;
  const answer = async (response: 'confirmed' | 'reschedule', message: string) => {
    await api('POST', `/interviews/${interview.id}/response`, { response, note });
    notify(message);
    setAsking(false);
    await onDone();
  };
  const confirm = () => answer('confirmed', 'Interview confirmed.').catch((err: unknown) => notify(messageOf(err), 'error'));
  return (
    <>
      {interview.candidateResponse !== 'confirmed' && <Button size="sm" onClick={() => void confirm()}>Confirm time</Button>}
      {interview.candidateResponse !== 'reschedule' && <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>Ask for another time</Button>}
      {asking && (
        <Modal title="Ask for another time" onClose={() => setAsking(false)}>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(() => answer('reschedule', 'Request sent to HR.')); }}>
            {error && <Alert>{error}</Alert>}
            <Field label="Which times would suit you?" error={fields.note} hint="This interview stays booked until HR moves it.">
              <textarea required rows={3} minLength={5} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className="field" />
            </Field>
            <ModalActions><Button variant="secondary" onClick={() => setAsking(false)}>Cancel</Button><Button type="submit" busy={busy}>Send request</Button></ModalActions>
          </form>
        </Modal>
      )}
    </>
  );
}

/** The checklist between an accepted offer and the first week. Candidates see it; HR edits it. */
export function OnboardingCard({ applicationId, tasks, editable, onChange }: {
  applicationId: string; tasks: OnboardingTask[]; editable?: boolean; onChange: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const { busy, error, run } = useAction();
  const path = `/applications/${applicationId}/onboarding`;
  const done = tasks.filter((task) => task.doneAt).length;
  const save = (work: () => Promise<unknown>) => void run(async () => { await work(); await onChange(); });
  if (tasks.length === 0) {
    return editable ? <Card title="Onboarding"><p className="text-sm text-soft mb-4">No checklist yet.</p>{error && <Alert>{error}</Alert>}<Button size="sm" icon={ListPlus} busy={busy} onClick={() => save(() => api('POST', path, {}))}>Create checklist</Button></Card> : null;
  }
  return (
    <Card title="Onboarding" description={`${done} of ${tasks.length} done`}>
      <div className="h-1.5 rounded-full bg-sunken overflow-hidden mb-4" aria-hidden><div className="h-full rounded-full bg-mark transition-[width] duration-500" style={{ width: `${(done / tasks.length) * 100}%` }} /></div>
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <ul className="space-y-1">
        {tasks.map((task) => {
          const Icon = task.doneAt ? CheckCircle2 : Circle;
          const text = <><Icon className={`w-4.5 h-4.5 mt-px shrink-0 ${task.doneAt ? 'text-brand' : 'text-muted'}`} aria-hidden /><span className={task.doneAt ? 'text-muted line-through' : 'text-ink'}>{task.title}</span></>;
          return (
            <li key={task.id} className="flex items-start gap-1 text-sm">
              {editable ? (
                <>
                  <label className="flex-1 flex items-start gap-2.5 rounded-lg px-2 py-1.5 cursor-pointer hover:bg-hover has-focus-visible:outline-2 has-focus-visible:outline-mark">
                    <input type="checkbox" className="sr-only" checked={Boolean(task.doneAt)} disabled={busy} onChange={() => save(() => api('PATCH', `${path}/${task.id}`, { done: !task.doneAt }))} />{text}
                  </label>
                  <IconButton label={`Remove ${task.title}`} icon={X} disabled={busy} className="p-1.5!" onClick={() => save(() => api('DELETE', `${path}/${task.id}`))} />
                </>
              ) : <span className="flex items-start gap-2.5 py-1.5">{text}<span className="sr-only">{task.doneAt ? '(done)' : '(to do)'}</span></span>}
            </li>
          );
        })}
      </ul>
      {editable && (
        <form className="flex gap-2 mt-4 no-print" onSubmit={(event) => { event.preventDefault(); save(async () => { await api('POST', path, { title }); setTitle(''); }); }}>
          <input required minLength={3} maxLength={120} aria-label="New onboarding task" placeholder="Add a task" value={title} onChange={(event) => setTitle(event.target.value)} className="field" /><Button type="submit" variant="secondary" disabled={busy}>Add</Button>
        </form>
      )}
    </Card>
  );
}

const RATINGS = ['Very poor', 'Poor', 'Okay', 'Good', 'Excellent'];

export function SurveyCard({ applicationId, onDone }: { applicationId: string; onDone: () => Promise<void> }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const { busy, error, run } = useAction();
  const notify = useToast();
  return (
    <Card title="How fair did this feel?" description="Optional. HR sees only averages and comments without your name, after at least 3 people have answered.">
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', `/applications/${applicationId}/survey`, { rating, comment }); notify('Thank you for the feedback.'); await onDone(); }); }}>
        {error && <Alert>{error}</Alert>}
        <fieldset className="flex items-center gap-1">
          <legend className="sr-only">Rating</legend>
          {RATINGS.map((label, index) => (
            <label key={label} title={label} className="cursor-pointer rounded-lg p-1 transition-transform hover:scale-110 has-focus-visible:outline-2 has-focus-visible:outline-mark">
              <input required type="radio" name="rating" checked={rating === index + 1} onChange={() => setRating(index + 1)} className="sr-only" aria-label={label} />
              <Star className={`w-7 h-7 transition-colors ${index < rating ? 'text-amber-500 fill-current' : 'text-muted'}`} aria-hidden />
            </label>
          ))}
          <span className="text-sm text-soft ml-2" aria-hidden>{RATINGS[rating - 1]}</span>
        </fieldset>
        <Field label="Anything we should change? (optional)"><textarea rows={2} maxLength={500} value={comment} onChange={(event) => setComment(event.target.value)} className="field" /></Field>
        <Button type="submit" variant="secondary" busy={busy}>Send feedback</Button>
      </form>
    </Card>
  );
}

import { useState, type FormEvent } from 'react';
import { api } from '../lib/api.ts';
import { isoDay, toLocalInput } from '../lib/format.ts';
import { useApi } from '../lib/useApi.ts';
import { MIN_DECISION_NOTE, ROLE_LABELS, STAGE_LABELS, needsDecisionNote } from '../shared/workflow.ts';
import type { ApplicationStage, Interview, UserRole } from '../types/ats.ts';
import { Alert, Button, Field, Modal, ModalActions, useAction } from './kit.tsx';

/** Moves one or many candidates, asking for a written reason when the rules require one. */
export function StageModal({ ids, label, from, to, onDone, onClose }: {
  ids: string[]; label: string; from: ApplicationStage[]; to: ApplicationStage; onDone: (message: string) => void; onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState('');
  const { busy, error, fields, run } = useAction();
  const reasonRequired = from.some((stage) => needsDecisionNote(stage, to));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (ids.length === 1) {
        await api('POST', `/applications/${ids[0]}/stage`, { stage: to, note, feedback });
        onDone(`${label} moved to ${STAGE_LABELS[to]}.`);
      } else {
        const result = await api<{ moved: number; skipped: string[] }>('POST', '/applications/bulk-stage', { ids, stage: to, note, feedback });
        onDone(`${result.moved} moved to ${STAGE_LABELS[to]}.${result.skipped.length ? ` ${result.skipped.length} skipped: ${result.skipped[0]}` : ''}`);
      }
      onClose();
    });
  };
  return (
    <Modal title={to === 'rejected' ? `Decline ${label}` : `Move ${label} to ${STAGE_LABELS[to]}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label={reasonRequired ? 'Reason (internal)' : 'Note (optional, internal)'} error={fields.note} hint={reasonRequired ? `At least ${MIN_DECISION_NOTE} characters, based on evidence. Recorded permanently.` : undefined}>
          <textarea rows={3} required={reasonRequired} minLength={reasonRequired ? MIN_DECISION_NOTE : undefined} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} className="field" />
        </Field>
        {to === 'rejected' && (
          <Field label="Feedback for the candidate (optional)" hint="The candidate can read this. The reason above stays private.">
            <textarea rows={3} maxLength={1000} value={feedback} onChange={(event) => setFeedback(event.target.value)} className="field" />
          </Field>
        )}
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={to === 'rejected' ? 'danger' : 'primary'} busy={busy}>{to === 'rejected' ? 'Decline' : `Move to ${STAGE_LABELS[to]}`}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

function tomorrowMorning(): Date {
  const date = new Date(Date.now() + 86_400_000);
  date.setHours(10, 0, 0, 0);
  return date;
}

export function InterviewModal({ applicationId, label, existing, onDone, onClose }: {
  applicationId: string; label: string; existing?: Interview; onDone: (message: string) => void; onClose: () => void;
}) {
  const { data, error: loadError } = useApi<{ panelists: { id: string; name: string; department: string; role: UserRole }[] }>('/panelists');
  const [form, setForm] = useState({
    startsAt: toLocalInput(existing ? new Date(existing.startsAt) : tomorrowMorning()), durationMin: existing?.durationMin ?? 45,
    mode: existing?.mode ?? 'video', location: existing?.location ?? '', panelistIds: existing?.panelists.map((panelist) => panelist.id) ?? [],
  });
  const { busy, error, fields, run } = useAction();
  const toggle = (id: string) =>
    setForm({ ...form, panelistIds: form.panelistIds.includes(id) ? form.panelistIds.filter((entry) => entry !== id) : [...form.panelistIds, id] });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const body = { ...form, startsAt: new Date(form.startsAt).toISOString() };
      if (existing) await api('PUT', `/interviews/${existing.id}`, body);
      else await api('POST', `/applications/${applicationId}/interviews`, body);
      onDone(existing ? 'Interview rescheduled.' : 'Interview scheduled.');
      onClose();
    });
  };
  return (
    <Modal title={`${existing ? 'Reschedule' : 'Schedule'} interview · ${label}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {(error || loadError) && <Alert>{error || loadError}</Alert>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Date and time (your time zone)" error={fields.startsAt}><input type="datetime-local" required value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} className="field" /></Field>
          <Field label="Length"><select value={form.durationMin} onChange={(event) => setForm({ ...form, durationMin: Number(event.target.value) })} className="field">{[30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></Field>
          <Field label="Format"><select value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value as Interview['mode'] })} className="field"><option value="video">Video call</option><option value="onsite">On site</option><option value="phone">Phone</option></select></Field>
          <Field label={form.mode === 'onsite' ? 'Address or room' : 'Meeting link or details'} error={fields.location}><input required value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} className="field" /></Field>
        </div>
        <fieldset>
          <legend className="text-xs font-semibold text-soft mb-2">Panel</legend>
          <div className="max-h-44 overflow-y-auto border border-line rounded-xl divide-y divide-line-soft">
            {data?.panelists.map((panelist) => (
              <label key={panelist.id} className="flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-hover">
                <input type="checkbox" checked={form.panelistIds.includes(panelist.id)} onChange={() => toggle(panelist.id)} className="accent-emerald-700" />
                <span className="font-medium text-ink">{panelist.name}</span><span className="text-xs text-muted">{panelist.department || ROLE_LABELS[panelist.role]}</span>
              </label>
            ))}
          </div>
          {form.panelistIds.length === 1 && <p className="text-xs text-warn mt-2">Two or more panelists make bias checks possible.</p>}
        </fieldset>
        <ModalActions>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" busy={busy} disabled={form.panelistIds.length === 0}>{existing ? 'Save changes' : 'Schedule'}</Button>
        </ModalActions>
      </form>
    </Modal>
  );
}

export function OfferModal({ applicationId, label, onDone, onClose }: { applicationId: string; label: string; onDone: (message: string) => void; onClose: () => void }) {
  const [form, setForm] = useState({ salary: '', startDate: isoDay(30), expiresAt: isoDay(7), message: '', note: '' });
  const { busy, error, fields, run } = useAction();
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });
  return (
    <Modal title={`Make an offer · ${label}`} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', `/applications/${applicationId}/offer`, form); onDone('Offer sent.'); onClose(); }); }}
      >
        {error && <Alert>{error}</Alert>}
        <Field label="Salary" error={fields.salary}><input required value={form.salary} onChange={set('salary')} placeholder="PKR 250,000 / month" className="field" /></Field>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Start date" error={fields.startDate}><input type="date" required value={form.startDate} onChange={set('startDate')} className="field" /></Field>
          <Field label="Respond by" error={fields.expiresAt}><input type="date" required value={form.expiresAt} onChange={set('expiresAt')} className="field" /></Field>
        </div>
        <Field label="Message to the candidate (optional)"><textarea rows={3} maxLength={2000} value={form.message} onChange={set('message')} className="field" /></Field>
        <Field label="Reason for this decision (internal)" error={fields.note} hint={`At least ${MIN_DECISION_NOTE} characters, based on evidence.`}><textarea rows={3} required minLength={MIN_DECISION_NOTE} maxLength={1000} value={form.note} onChange={set('note')} className="field" /></Field>
        <ModalActions><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Send offer</Button></ModalActions>
      </form>
    </Modal>
  );
}

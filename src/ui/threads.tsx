import { CalendarPlus, MessageSquare, Send } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, download, messageOf } from '../lib/api.ts';
import { formatDateTime } from '../lib/format.ts';
import { useSession } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import type { AppMessage, ApplicationStage, Interview, TimelineEvent } from '../types/ats.ts';
import { Alert, Badge, Button, EmptyState, useAction, useToast } from './kit.tsx';

export interface MessageTemplate { id: string; name: string; body: string }

export function MessageThread({ applicationId, jobTitle, messages, viewer, onSent }: {
  applicationId: string; jobTitle: string; messages: AppMessage[]; viewer: 'candidate' | 'hr'; onSent: () => Promise<void>;
}) {
  const { meta } = useSession();
  const { data } = useApi<{ templates: MessageTemplate[] }>(viewer === 'hr' ? '/admin/templates' : null);
  const [body, setBody] = useState('');
  const insert = (id: string) => {
    const template = data?.templates.find((entry) => entry.id === id);
    if (template) setBody(template.body.replaceAll('{role}', jobTitle).replaceAll('{company}', meta.companyName));
  };
  const { busy, error, run } = useAction();
  return (
    <div className="space-y-4">
      {messages.length === 0 ? <EmptyState icon={MessageSquare} title="No messages yet" /> : (
        <ul className="space-y-3 max-h-96 overflow-y-auto">
          {messages.map((message) => {
            const mine = message.from === viewer;
            return (
              <li key={message.id} className={`max-w-[85%] w-fit rounded-2xl px-4 py-2.5 text-sm ${mine ? 'ml-auto bg-brand-soft' : 'bg-sunken'}`}>
                <p className="text-ink whitespace-pre-wrap break-words">{message.body}</p>
                <p className="text-xs text-muted mt-1">{mine ? 'You' : message.from === 'hr' ? 'HR team' : 'Candidate'} · {formatDateTime(message.createdAt)}</p>
              </li>
            );
          })}
        </ul>
      )}
      {error && <Alert>{error}</Alert>}
      {data && data.templates.length > 0 && (
        <select aria-label="Insert a message template" value="" onChange={(event) => insert(event.target.value)} className="field w-auto! max-w-full text-xs">
          <option value="">Use a template…</option>
          {data.templates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
        </select>
      )}
      <form
        className="flex gap-2 items-end"
        onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', `/applications/${applicationId}/messages`, { body }); setBody(''); await onSent(); }); }}
      >
        <textarea required rows={2} maxLength={2000} aria-label="Message" placeholder={viewer === 'hr' ? 'Write to the candidate' : 'Write to the HR team'} value={body} onChange={(event) => setBody(event.target.value)} className="field" />
        <Button type="submit" icon={Send} busy={busy}>Send</Button>
      </form>
      {viewer === 'candidate' && <p className="text-xs text-muted">Your name and contact details are removed from messages so your application stays blind.</p>}
    </div>
  );
}

export function Timeline({ events, labels }: { events: TimelineEvent[]; labels: Record<ApplicationStage, string> }) {
  return (
    <ol className="space-y-4 border-l-2 border-line pl-5">
      {events.map((event) => (
        <li key={event.id} className="relative">
          <span className="absolute -left-[1.6rem] top-1.5 w-2.5 h-2.5 rounded-full bg-mark ring-4 ring-surface" aria-hidden />
          <p className="text-sm font-semibold text-ink">{labels[event.toStage]}</p>
          <p className="text-xs text-muted">{formatDateTime(event.at)}{event.actor && ` · ${event.actor}`}</p>
          {event.note && <p className="text-sm text-soft mt-1">{event.note}</p>}
        </li>
      ))}
    </ol>
  );
}

const MODES = { video: 'Video call', onsite: 'On site', phone: 'Phone' };

/** Only web links become clickable; anything else is shown as plain text. */
function Location({ value }: { value: string }) {
  return /^https:\/\//i.test(value)
    ? <a href={value} target="_blank" rel="noopener noreferrer" className="text-brand underline break-all">{value}</a>
    : <span>{value}</span>;
}

export function InterviewItem({ interview, showCandidate, showScores, children }: { interview: Interview; showCandidate?: boolean; showScores?: boolean; children?: ReactNode }) {
  const notify = useToast();
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 py-4">
      <div className="space-y-1 text-sm min-w-0">
        <p className="font-semibold text-ink">
          {new Date(interview.startsAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          <span className="font-normal text-muted"> · {interview.durationMin} min · {MODES[interview.mode]}</span>{' '}
          {interview.status === 'cancelled' ? <Badge tone="danger">Cancelled</Badge> : interview.candidateResponse === 'confirmed' ? <Badge tone="brand">Confirmed</Badge> : interview.candidateResponse === 'reschedule' && <Badge tone="warn">New time requested</Badge>}
        </p>
        <p className="text-soft">{showCandidate && <span className="font-mono font-semibold">{interview.blindCode} · </span>}{interview.jobTitle}</p>
        <p className="text-soft"><Location value={interview.location} /></p>
        {interview.candidateNote && <p className="text-soft">“{interview.candidateNote}”</p>}
        <p className="text-xs text-muted">With {interview.panelists.map((panelist) => `${panelist.name}${showScores ? (panelist.submitted ? ' (scored)' : ' (not scored)') : ''}`).join(', ')}</p>
      </div>
      <div className="flex flex-wrap gap-2 no-print">
        {interview.status === 'scheduled' && (
          <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => download('GET', `/interviews/${interview.id}/calendar.ics`, 'interview.ics').catch((err: unknown) => notify(messageOf(err), 'error'))}>Add to calendar</Button>
        )}
        {children}
      </div>
    </div>
  );
}

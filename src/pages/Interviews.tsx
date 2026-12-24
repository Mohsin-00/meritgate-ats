import { CalendarDays, ClipboardCheck } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { navigate } from '../lib/router.tsx';
import { useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import type { Interview } from '../types/ats.ts';
import { InterviewModal } from '../ui/hiringDialogs.tsx';
import { Button, Card, ConfirmModal, EmptyState, Loading, PageHeader, Tabs, useToast } from '../ui/kit.tsx';
import { InterviewAnswer } from '../ui/lifecycle.tsx';
import { MonthCalendar } from '../ui/MonthCalendar.tsx';
import { InterviewItem } from '../ui/threads.tsx';

export function Interviews() {
  const { role } = useUser();
  const { data, error, reload } = useApi<{ interviews: Interview[] }>('/interviews');
  const [tab, setTab] = useState<'upcoming' | 'past' | 'calendar'>('upcoming');
  const [editing, setEditing] = useState<Interview | null>(null);
  const [cancelling, setCancelling] = useState<Interview | null>(null);
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const isUpcoming = (item: Interview) => item.status === 'scheduled' && Date.parse(item.startsAt) + item.durationMin * 60_000 > Date.now();
  const upcoming = data.interviews.filter(isUpcoming);
  const past = data.interviews.filter((item) => !isUpcoming(item)).reverse();
  const visible = tab === 'upcoming' ? upcoming : past;
  const renderItem = (item: Interview) => {
    const unscored = !item.panelists.some((panelist) => panelist.submitted);
    return (
      <InterviewItem key={item.id} interview={item} showCandidate={role !== 'candidate'} showScores={role !== 'candidate' && Date.parse(item.startsAt) < Date.now()}>
        {role === 'candidate' && <><InterviewAnswer interview={item} onDone={reload} /><Button size="sm" variant="ghost" onClick={() => navigate(`/app/applications/${item.applicationId}`)}>Application</Button></>}
        {role === 'panelist' && item.status === 'scheduled' && ['interview_panel', 'calibration'].includes(item.stage) && <Button size="sm" icon={ClipboardCheck} onClick={() => navigate(`/app/scoring/${item.applicationId}`)}>Open script</Button>}
        {role === 'hr_admin' && <>
          <Button size="sm" variant="ghost" onClick={() => navigate(`/app/candidates/${item.applicationId}`)}>Candidate</Button>
          {isUpcoming(item) && unscored && <><Button size="sm" variant="secondary" onClick={() => setEditing(item)}>Reschedule</Button><Button size="sm" variant="ghost" onClick={() => setCancelling(item)}>Cancel</Button></>}
        </>}
      </InterviewItem>
    );
  };
  return (
    <div>
      <PageHeader title="Interviews" description={role === 'candidate' ? 'Times are shown in your time zone.' : 'Times are shown in your time zone. Candidates appear by anonymous ID.'} />
      <Tabs label="When" active={tab} onChange={setTab} items={[{ key: 'upcoming', label: 'Upcoming', count: upcoming.length }, { key: 'past', label: 'Past and cancelled', count: past.length }, { key: 'calendar', label: 'Calendar' }]} />
      <div key={tab} className="animate-page mt-5">
        {tab === 'calendar' ? <MonthCalendar interviews={data.interviews} nameOf={(item) => (role === 'candidate' ? item.jobTitle : item.blindCode)} renderItem={renderItem} />
          : visible.length === 0 ? <EmptyState icon={CalendarDays} title={tab === 'upcoming' ? 'No upcoming interviews' : 'Nothing here yet'} />
          : <Card><div className="divide-y divide-line-soft -my-4">{visible.map(renderItem)}</div></Card>}
      </div>
      {editing && <InterviewModal applicationId={editing.applicationId} label={editing.blindCode} existing={editing} onClose={() => setEditing(null)} onDone={(message) => { notify(message); void reload(); }} />}
      {cancelling && <ConfirmModal title="Cancel this interview?" body={<p>The panel and the candidate will be notified.</p>} confirmLabel="Cancel interview" danger onClose={() => setCancelling(null)} onConfirm={async () => { await api('POST', `/interviews/${cancelling.id}/cancel`); notify('Interview cancelled.'); await reload(); }} />}
    </div>
  );
}

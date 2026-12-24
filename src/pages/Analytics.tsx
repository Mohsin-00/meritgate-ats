import { plural } from '../lib/format.ts';
import { useApi } from '../lib/useApi.ts';
import { BarList, ColumnChart } from '../ui/charts.tsx';
import { Card, Loading, PageHeader, Stat } from '../ui/kit.tsx';

interface Group {
  label: string;
  applications: number;
  hires: number;
  averageMatch: number;
}
interface AnalyticsData {
  totals: { applications: number; active: number; hires: number; daysToHire: number | null; offerAcceptance: number | null };
  funnel: { stage: string; label: string; count: number }[];
  stageDays: { label: string; days: number | null }[];
  bySource: Group[];
  byRole: Group[];
  weekly: { week: string; count: number }[];
  raters: { name: string; scorecards: number; average: number }[];
  raterAverage: number | null;
  skillGaps: { skill: string; role: string; applicants: number; missing: number }[];
  experience: { responses: number; needed: number; average: number | null; ratings: number[]; comments: string[] };
}

const OUTLIER_POINTS = 0.75;
const MIN_SCORECARDS = 3;

function GroupTable({ rows, name }: { rows: Group[]; name: string }) {
  return (
    <div className="overflow-x-auto"><table className="w-full text-sm">
      <thead><tr className="text-left text-xs text-muted border-b border-line"><th className="py-2 pr-3 font-semibold">{name}</th>{['Applied', 'Hired', 'Avg match'].map((label) => <th key={label} className="py-2 px-3 font-semibold text-right">{label}</th>)}</tr></thead>
      <tbody className="divide-y divide-line-soft tabular-nums">{rows.map((row) => <tr key={row.label}><td className="py-2.5 pr-3 font-medium text-ink">{row.label}</td><td className="py-2.5 px-3 text-right">{row.applications}</td><td className="py-2.5 px-3 text-right">{row.hires}</td><td className="py-2.5 px-3 text-right">{row.averageMatch}%</td></tr>)}</tbody>
    </table></div>
  );
}

export function Analytics() {
  const { data, error, reload } = useApi<AnalyticsData>('/admin/analytics');
  if (!data) return <Loading error={error} onRetry={reload} />;
  const { totals } = data;
  const applied = data.funnel[0]?.count ?? 0;
  const { experience } = data;
  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="All roles, all time." />
      <div className="stagger grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Applications" value={totals.applications} note={`${totals.active} active`} />
        <Stat label="Hires" value={totals.hires} />
        <Stat label="Average days to hire" value={totals.daysToHire ?? '—'} note="Application to accepted offer" />
        <Stat label="Offer acceptance" value={totals.offerAcceptance === null ? '—' : `${totals.offerAcceptance}%`} note="Of offers answered" />
      </div>
      <div className="stagger grid gap-6 lg:grid-cols-2 items-start">
        <Card title="Hiring funnel" description="How many candidates got at least this far.">
          <BarList items={data.funnel.map((step) => ({ key: step.stage, label: step.label, value: step.count, detail: applied ? `${Math.round((step.count / applied) * 100)}%` : undefined }))} />
        </Card>
        <Card title="Applications per week" description="Last eight weeks, by week starting Monday.">
          <ColumnChart label="Applications per week" items={data.weekly.map((week) => ({ key: week.week, value: week.count, label: new Date(`${week.week}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) }))} />
        </Card>
        <Card title="Average days in each stage" description="Based on candidates who have moved on.">
          <BarList items={data.stageDays.map((stage) => ({ key: stage.label, label: stage.label, value: stage.days, display: stage.days === null ? '—' : plural(stage.days, 'day') }))} />
        </Card>
        <Card title="Rater calibration" description={data.raterAverage === null ? 'No scorecards yet.' : `Panel average ${data.raterAverage.toFixed(2)} of 5. A gap may reflect who they interviewed, so use it to start a conversation.`}>
          <ul className="divide-y divide-line-soft">
            {data.raters.map((rater) => {
              const gap = rater.average - (data.raterAverage ?? 0);
              const note = rater.scorecards < MIN_SCORECARDS ? 'Too few to judge' : Math.abs(gap) < OUTLIER_POINTS ? 'In line' : gap > 0 ? 'Scores higher than others' : 'Scores lower than others';
              return <li key={rater.name} className="py-3 flex items-baseline justify-between gap-3 text-sm"><span><span className="font-medium text-ink">{rater.name}</span> <span className="text-xs text-muted">{plural(rater.scorecards, 'scorecard')}</span></span><span className="text-right"><span className="font-mono font-semibold text-ink">{rater.average.toFixed(2)}</span> <span className="text-xs text-muted">{note}</span></span></li>;
            })}
          </ul>
        </Card>
        <Card title="Missing skills" description="Required skills that applicants to open roles most often lack. Check whether each one is really essential.">
          {data.skillGaps.length === 0 ? <p className="text-sm text-muted">No gaps in the open roles.</p> : <BarList max={100} items={data.skillGaps.map((gap) => ({ key: `${gap.role}-${gap.skill}`, label: `${gap.skill} · ${gap.role}`, value: Math.round((gap.missing / gap.applicants) * 100), display: `${gap.missing} of ${gap.applicants}` }))} />}
        </Card>
        <Card title="Candidate experience" description={experience.average === null ? `Shown once ${experience.needed} candidates have answered, so nobody can be identified. ${experience.responses} so far.` : `Average ${experience.average.toFixed(1)} of 5 from ${plural(experience.responses, 'answer')}.`}>
          {experience.average !== null && <BarList items={experience.ratings.map((count, index) => ({ key: String(index), label: plural(index + 1, 'star'), value: count })).reverse()} />}
          {experience.comments.length > 0 && <ul className="mt-5 space-y-3">{experience.comments.map((comment, index) => <li key={index} className="border-l-2 border-mark pl-4 text-sm text-soft">{comment}</li>)}</ul>}
        </Card>
        <Card title="By source"><GroupTable rows={data.bySource} name="Source" /></Card>
        <Card title="By role"><GroupTable rows={data.byRole} name="Role" /></Card>
      </div>
    </div>
  );
}

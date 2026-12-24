import { ArrowLeftRight, Download, FilePlus2, LayoutGrid, List, Search, Star, Users } from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { api, download, messageOf } from '../lib/api.ts';
import { daysSince, plural } from '../lib/format.ts';
import { Link, navigate, useQueryString } from '../lib/router.tsx';
import { useApi } from '../lib/useApi.ts';
import { HR_TRANSITIONS, STAGE_LABELS } from '../shared/workflow.ts';
import type { ApplicationStage, StaffApplication } from '../types/ats.ts';
import { StageModal } from '../ui/hiringDialogs.tsx';
import { Badge, Button, EmptyState, IconButton, Loading, PageHeader, StageBadge, useToast } from '../ui/kit.tsx';

const SORTS = {
  newest: { label: 'Newest first', compare: (a: StaffApplication, b: StaffApplication) => b.createdAt.localeCompare(a.createdAt) },
  match: { label: 'Best skill match', compare: (a: StaffApplication, b: StaffApplication) => b.skillMatchScore - a.skillMatchScore },
  score: { label: 'Highest panel score', compare: (a: StaffApplication, b: StaffApplication) => (b.averageScore ?? 0) - (a.averageScore ?? 0) },
  years: { label: 'Most experience', compare: (a: StaffApplication, b: StaffApplication) => b.yearsExperience - a.yearsExperience },
  waiting: { label: 'Longest in stage', compare: (a: StaffApplication, b: StaffApplication) => a.stageChangedAt.localeCompare(b.stageChangedAt) },
};
const BOARD: ApplicationStage[] = ['blind_review', 'interview_panel', 'calibration', 'offer', 'hired', 'rejected'];
const MAX_COMPARE = 4;

type Move = { ids: string[]; label: string; from: ApplicationStage[]; to: ApplicationStage };

export function Candidates() {
  const params = useQueryString();
  const { data, error, reload } = useApi<{ applications: StaffApplication[] }>('/applications');
  const notify = useToast();
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState(params.get('stage') ?? '');
  const [job, setJob] = useState(params.get('job') ?? '');
  const [starredOnly, setStarredOnly] = useState(false);
  const [sort, setSort] = useState<keyof typeof SORTS>('newest');
  const [board, setBoard] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [move, setMove] = useState<Move | null>(null);

  const apps = data?.applications ?? [];
  const jobs = useMemo(() => [...new Map(apps.map((app) => [app.jobId, app.jobTitle]))].sort((a, b) => a[1].localeCompare(b[1])), [apps]);
  const term = query.trim().toLowerCase();
  const visible = apps
    .filter((app) =>
      (!term || [app.blindCode, app.jobTitle, ...app.skills, ...app.tags].join(' ').toLowerCase().includes(term)) &&
      (!stage || board || app.stage === stage) && (!job || app.jobId === job) && (!starredOnly || app.starred))
    .sort(SORTS[sort].compare);
  const chosen = visible.filter((app) => selected.has(app.id));
  // Offer only the moves that are legal for everyone selected.
  const targets = chosen.length ? HR_TRANSITIONS[chosen[0].stage].filter((to) => chosen.every((app) => HR_TRANSITIONS[app.stage].includes(to))) : [];

  const toggle = (id: string) => setSelected((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const star = async (app: StaffApplication) => {
    try {
      await api('PATCH', `/applications/${app.id}`, { starred: !app.starred });
      await reload();
    } catch (err) {
      notify(messageOf(err), 'error');
    }
  };
  const drop = (event: DragEvent, to: ApplicationStage) => {
    event.preventDefault();
    const app = apps.find((entry) => entry.id === event.dataTransfer.getData('text/plain'));
    if (!app || app.stage === to) return;
    if (HR_TRANSITIONS[app.stage].includes(to)) setMove({ ids: [app.id], label: app.blindCode, from: [app.stage], to });
    else notify(to === 'offer' || to === 'hired' ? 'Open the candidate to make an offer. Accepting it completes the hire.' : `A candidate cannot move from ${STAGE_LABELS[app.stage]} to ${STAGE_LABELS[to]}.`, 'error');
  };

  return (
    <div>
      <PageHeader
        title="Candidates" description="Everyone is shown by an anonymous ID until scoring is complete."
        actions={<>
          <Button variant="secondary" icon={Download} onClick={() => download('GET', '/applications/export.csv', 'pipeline.csv').catch((err: unknown) => notify(messageOf(err), 'error'))}>Export CSV</Button>
          <Button icon={FilePlus2} onClick={() => navigate('/app/intake')}>Add a CV</Button>
        </>}
      />
      <div className="flex flex-wrap gap-2.5 mb-4">
        <div className="relative flex-1 min-w-52">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input type="search" aria-label="Search candidates" placeholder="Search ID, role, skill or tag" value={query} onChange={(event) => setQuery(event.target.value)} className="field pl-10!" />
        </div>
        {!board && (
          <select aria-label="Stage" value={stage} onChange={(event) => setStage(event.target.value)} className="field w-auto!">
            <option value="">All stages</option>{Object.entries(STAGE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        )}
        <select aria-label="Role" value={job} onChange={(event) => setJob(event.target.value)} className="field w-auto! max-w-56">
          <option value="">All roles</option>{jobs.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(event) => setSort(event.target.value as keyof typeof SORTS)} className="field w-auto!">
          {Object.entries(SORTS).map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
        </select>
        <Button variant={starredOnly ? 'primary' : 'secondary'} icon={Star} aria-pressed={starredOnly} onClick={() => setStarredOnly(!starredOnly)}>Shortlist</Button>
        <Button variant="secondary" icon={board ? List : LayoutGrid} onClick={() => { setBoard(!board); setSelected(new Set()); }}>{board ? 'Table' : 'Board'}</Button>
      </div>

      {chosen.length > 0 && (
        <div className="sticky top-16 z-10 mb-4 flex flex-wrap items-center gap-2 bg-zinc-900 text-white border border-zinc-700 rounded-xl px-4 py-2.5 text-sm">
          <span className="font-semibold mr-2">{chosen.length} selected</span>
          {targets.map((to) => (
            <Button key={to} size="sm" variant={to === 'rejected' ? 'danger' : 'primary'} onClick={() => setMove({ ids: chosen.map((app) => app.id), label: chosen.length === 1 ? chosen[0].blindCode : plural(chosen.length, 'candidate'), from: chosen.map((app) => app.stage), to })}>
              {to === 'rejected' ? 'Decline' : `Move to ${STAGE_LABELS[to]}`}
            </Button>
          ))}
          {chosen.length >= 2 && chosen.length <= MAX_COMPARE && <Button size="sm" variant="secondary" icon={ArrowLeftRight} onClick={() => navigate(`/app/compare?ids=${chosen.map((app) => app.id).join(',')}`)}>Compare</Button>}
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-xs underline">Clear</button>
        </div>
      )}

      {!data ? <Loading error={error} onRetry={reload} /> : visible.length === 0 ? (
        <EmptyState icon={Users} title={apps.length ? 'No candidates match your filters' : 'No candidates yet'}><p>{apps.length ? 'Try clearing a filter.' : 'Share an open role or add a CV to get started.'}</p></EmptyState>
      ) : board ? (
        <div className="flex gap-4 overflow-x-auto pb-4 items-start">
          {BOARD.map((column) => {
            const cards = visible.filter((app) => app.stage === column);
            return (
              <section key={column} aria-label={STAGE_LABELS[column]} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, column)} className="w-64 shrink-0 bg-sunken rounded-2xl p-3 min-h-64">
                <h2 className="flex justify-between text-sm font-bold text-ink px-1 mb-3">{STAGE_LABELS[column]}<span className="text-muted tabular-nums">{cards.length}</span></h2>
                <ul className="space-y-2.5">
                  {cards.map((app) => (
                    <li key={app.id} draggable onDragStart={(event) => event.dataTransfer.setData('text/plain', app.id)} className="bg-surface border border-line rounded-xl p-3.5 cursor-grab active:cursor-grabbing">
                      <Link to={`/app/candidates/${app.id}`} draggable={false} className="font-mono text-sm font-bold text-ink hover:text-brand">{app.blindCode}</Link>
                      <p className="text-xs text-soft mt-1">{app.jobTitle}</p>
                      <p className="text-xs text-muted mt-2 tabular-nums">{app.skillMatchScore}% match · {app.yearsExperience} yrs · {daysSince(app.stageChangedAt)}d here</p>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="bg-surface border border-line rounded-2xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted border-b border-line">
                <th className="py-3 pl-4 w-10"><input type="checkbox" aria-label="Select all" checked={chosen.length === visible.length} onChange={() => setSelected(chosen.length === visible.length ? new Set() : new Set(visible.map((app) => app.id)))} className="accent-emerald-700" /></th>
                {['Candidate', 'Role', 'Experience', 'Skill match', 'Panel score', 'Stage', 'In stage'].map((name) => <th key={name} className="py-3 px-3 font-semibold whitespace-nowrap">{name}</th>)}
                <th className="w-10"><span className="sr-only">Shortlist</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {visible.map((app) => (
                <tr key={app.id} className="hover:bg-hover">
                  <td className="py-3 pl-4"><input type="checkbox" aria-label={`Select ${app.blindCode}`} checked={selected.has(app.id)} onChange={() => toggle(app.id)} className="accent-emerald-700" /></td>
                  <td className="py-3 px-3">
                    <Link to={`/app/candidates/${app.id}`} className="font-mono font-bold text-ink hover:text-brand whitespace-nowrap">{app.blindCode}</Link>
                    {app.tags.length > 0 && <span className="flex flex-wrap gap-1 mt-1">{app.tags.map((tag) => <Badge key={tag}>{tag}</Badge>)}</span>}
                  </td>
                  <td className="py-3 px-3 text-soft">{app.jobTitle}</td>
                  <td className="py-3 px-3 whitespace-nowrap tabular-nums">{app.yearsExperience} yrs{app.belowMinYears && <span className="block mt-1"><Badge tone="warn">Below minimum</Badge></span>}</td>
                  <td className="py-3 px-3 tabular-nums"><span className="flex items-center gap-2"><span className="w-12 h-1.5 rounded-r bg-sunken overflow-hidden" aria-hidden><span className="block h-full bg-mark" style={{ width: `${app.skillMatchScore}%` }} /></span>{app.skillMatchScore}%</span></td>
                  <td className="py-3 px-3 tabular-nums">{app.averageScore?.toFixed(2) ?? <span className="text-muted">—</span>}</td>
                  <td className="py-3 px-3"><StageBadge stage={app.stage} /></td>
                  <td className="py-3 px-3 text-muted whitespace-nowrap tabular-nums">{plural(daysSince(app.stageChangedAt), 'day')}</td>
                  <td className="pr-3"><IconButton label={app.starred ? `Remove ${app.blindCode} from shortlist` : `Shortlist ${app.blindCode}`} icon={Star} aria-pressed={app.starred} onClick={() => void star(app)} className={app.starred ? 'text-amber-500! [&_svg]:fill-current' : ''} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {move && <StageModal {...move} onClose={() => setMove(null)} onDone={(message) => { notify(message); setSelected(new Set()); void reload(); }} />}
    </div>
  );
}

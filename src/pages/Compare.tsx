import { ArrowLeft } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { Link, useQueryString } from '../lib/router.tsx';
import { Alert, Badge, Loading, PageHeader, StageBadge } from '../ui/kit.tsx';
import type { Dossier } from './CandidateDossier.tsx';

export function Compare() {
  const ids = useQueryString().get('ids') ?? '';
  const [people, setPeople] = useState<Dossier[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    Promise.all(ids.split(',').filter(Boolean).slice(0, 4).map((id) => api<Dossier>('GET', `/applications/${encodeURIComponent(id)}`)))
      .then((loaded) => { if (current) setPeople(loaded); })
      .catch((err: unknown) => { if (current) setError(messageOf(err)); });
    return () => { current = false; };
  }, [ids]);
  if (!people) return <Loading error={error} />;
  const rows: [string, (person: Dossier) => ReactNode][] = [
    ['Stage', ({ application }) => <StageBadge stage={application.stage} />],
    ['Role', ({ application }) => application.jobTitle],
    ['Skill match', ({ application }) => <strong>{application.skillMatchScore}%</strong>],
    ['Panel average', ({ application, scorecardsSealed }) => (scorecardsSealed ? 'Sealed until you score' : application.averageScore?.toFixed(2) ?? 'Not scored')],
    ['Experience', ({ application }) => `${application.yearsExperience} years`],
    ['Has', ({ match }) => <span className="flex flex-wrap gap-1">{match.matched.map((skill) => <Badge key={skill} tone="brand">{skill}</Badge>)}</span>],
    ['Missing', ({ match }) => (match.missing.length ? <span className="flex flex-wrap gap-1">{match.missing.map((skill) => <Badge key={skill} tone="warn">{skill}</Badge>)}</span> : 'Nothing')],
    ['Qualification', ({ application }) => application.educationSummary],
    ['Evidence', ({ application }) => <span className="text-soft leading-relaxed">{application.workSummary}</span>],
  ];
  return (
    <div>
      <Link to="/app/candidates" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink mb-4 no-print"><ArrowLeft className="w-4 h-4" aria-hidden />All candidates</Link>
      <PageHeader title="Compare candidates" description="Side by side, with identities still hidden." />
      {new Set(people.map((person) => person.job.id)).size > 1 && <div className="mb-4"><Alert tone="warn">These candidates applied for different roles, so skill match is not directly comparable.</Alert></div>}
      <div className="bg-surface border border-line rounded-2xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left"><td className="w-32" />{people.map(({ application }) => <th key={application.id} className="p-4 min-w-56"><Link to={`/app/candidates/${application.id}`} className="font-mono font-bold text-ink hover:text-brand">{application.blindCode}</Link></th>)}</tr></thead>
          <tbody className="divide-y divide-line-soft">{rows.map(([label, render]) => <tr key={label} className="align-top"><th scope="row" className="p-4 text-left text-xs font-semibold text-muted">{label}</th>{people.map((person) => <td key={person.application.id} className="p-4">{render(person)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

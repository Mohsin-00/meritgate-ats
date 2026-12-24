import { Database, Download, Plus, ShieldCheck, ShieldX, UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { api, download, messageOf } from '../lib/api.ts';
import { formatDateTime, plural, timeAgo } from '../lib/format.ts';
import { useSession, useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import { ROLE_LABELS } from '../shared/workflow.ts';
import type { StaffRole, UserRole } from '../types/ats.ts';
import { Alert, Badge, Button, Card, ConfirmModal, CopyField, Field, Loading, Modal, ModalActions, PageHeader, useAction, useToast } from '../ui/kit.tsx';
import type { MessageTemplate } from '../ui/threads.tsx';
import { PasswordInput } from './Auth.tsx';

interface TeamUser {
  id: string; name: string; email: string; role: UserRole; department: string; status: 'active' | 'disabled';
  twoFactorEnabled: boolean; lastLoginAt: string | null; resetRequestedAt: string | null;
}
interface Invite { id: string; email: string; role: StaffRole; department: string; expiresAt: string }
interface AccessRequest { id: string; userId: string; department: string; createdAt: string }

/** Turns a registered account into a staff account, whether or not the person asked for it. */
function StaffAccessModal({ user, department, onDone, onClose }: { user: TeamUser; department: string; onDone: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState({ role: 'panelist' as StaffRole, department });
  const { busy, error, fields, run } = useAction();
  const notify = useToast();
  return (
    <Modal title={`Give ${user.name} staff access`} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('PATCH', `/admin/users/${user.id}`, form); notify(`${user.name} can now sign in as staff.`); await onDone(); onClose(); }); }}>
        {error && <Alert>{error}</Alert>}
        <p className="text-sm text-soft">They keep their password. MeritGate does not check who owns an email address, so first ask {user.name} in person or by phone whether they registered as {user.email}.</p>
        <Field label="Role"><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as StaffRole })} className="field"><option value="panelist">{ROLE_LABELS.panelist}</option><option value="hr_admin">{ROLE_LABELS.hr_admin}</option></select></Field>
        <Field label="Department" error={fields.department}><input required value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} className="field" /></Field>
        <ModalActions><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Give access</Button></ModalActions>
      </form>
    </Modal>
  );
}

function InviteModal({ onLink, onClose }: { onLink: (link: { title: string; url: string }) => void; onClose: () => void }) {
  const [form, setForm] = useState({ email: '', role: 'panelist' as StaffRole, department: '' });
  const { busy, error, fields, run } = useAction();
  return (
    <Modal title="Invite a colleague" onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { const link = await api<{ path: string }>('POST', '/admin/invites', form); onLink({ title: `Invitation for ${form.email}`, url: window.location.origin + link.path }); }); }}>
        {error && <Alert>{error}</Alert>}
        <Field label="Work email" error={fields.email}><input type="email" required autoFocus value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="field" /></Field>
        <Field label="Role" hint={form.role === 'hr_admin' ? 'Full access, including identities and settings' : 'Sees only candidates they interview, without identity'}><select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as StaffRole })} className="field"><option value="panelist">Interview Panelist</option><option value="hr_admin">HR Admin</option></select></Field>
        <Field label="Department" error={fields.department}><input required value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} className="field" /></Field>
        <ModalActions><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy}>Create link</Button></ModalActions>
      </form>
    </Modal>
  );
}

export function Team() {
  const me = useUser();
  const { data, error, reload } = useApi<{ users: TeamUser[]; invites: Invite[]; requests: AccessRequest[] }>('/admin/users');
  const [inviting, setInviting] = useState(false);
  const [link, setLink] = useState<{ title: string; url: string } | null>(null);
  const [changing, setChanging] = useState<{ user: TeamUser; patch: { role?: StaffRole; status?: TeamUser['status'] }; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [promoting, setPromoting] = useState<TeamUser | null>(null);
  const notify = useToast();
  if (!data) return <Loading error={error} onRetry={reload} />;
  const term = query.trim().toLowerCase();
  const users = data.users.filter((user) => !term || `${user.name} ${user.email} ${user.department}`.toLowerCase().includes(term));
  const staffWithout2fa = data.users.filter((user) => user.role !== 'candidate' && user.status === 'active' && !user.twoFactorEnabled).length;
  const reset = async (user: TeamUser) => {
    try {
      const created = await api<{ path: string }>('POST', `/admin/users/${user.id}/reset-link`);
      setLink({ title: `Password reset for ${user.name}`, url: window.location.origin + created.path });
    } catch (err) {
      notify(messageOf(err), 'error');
    }
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Team and access" description="Everyone can register. You decide who becomes staff, and with which role." actions={<Button icon={UserPlus} onClick={() => setInviting(true)}>Invite</Button>} />
      {staffWithout2fa > 0 && <Alert tone="warn">{plural(staffWithout2fa, 'staff account')} without two-factor sign-in. Each person can turn it on under My account.</Alert>}
      {data.requests.length > 0 && (
        <Card title="Access requests" description="These people registered and say they work here.">
          <ul className="divide-y divide-line-soft -my-3">
            {data.requests.map((request) => {
              const user = data.users.find((entry) => entry.id === request.userId);
              return user && (
                <li key={request.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="min-w-0"><span className="font-medium text-ink">{user.name}</span><span className="block text-xs text-muted mt-0.5 break-words">{user.email} · {request.department} · {timeAgo(request.createdAt)}</span></span>
                  <span className="flex gap-2"><Button size="sm" onClick={() => setPromoting(user)}>Approve</Button><Button size="sm" variant="ghost" onClick={() => api('DELETE', `/admin/access-requests/${request.id}`).then(reload).catch((err: unknown) => notify(messageOf(err), 'error'))}>Decline</Button></span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {data.invites.length > 0 && (
        <Card title="Pending invitations"><ul className="divide-y divide-line-soft -my-3">{data.invites.map((invite) => <li key={invite.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"><span><span className="font-medium text-ink">{invite.email}</span> <span className="text-muted">{ROLE_LABELS[invite.role]} · expires {formatDateTime(invite.expiresAt)}</span></span><Button size="sm" variant="ghost" onClick={() => api('DELETE', `/admin/invites/${invite.id}`).then(reload).catch((err: unknown) => notify(messageOf(err), 'error'))}>Revoke</Button></li>)}</ul></Card>
      )}
      <Card>
        <input type="search" aria-label="Search people" placeholder="Search people" value={query} onChange={(event) => setQuery(event.target.value)} className="field mb-4" />
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted border-b border-line">{['Person', 'Role', 'Two-factor', 'Last sign-in', ''].map((name, i) => <th key={i} className={`py-2 pr-4 font-semibold whitespace-nowrap ${i > 0 && name ? 'hidden md:table-cell' : ''}`}>{name || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
          <tbody className="divide-y divide-line-soft">
            {users.map((user) => (
              <tr key={user.id}>
                <td className="py-3 pr-4"><p className="font-medium text-ink">{user.name} {user.status === 'disabled' && <Badge tone="danger">Disabled</Badge>} {user.resetRequestedAt && <Badge tone="warn">Asked for a reset {timeAgo(user.resetRequestedAt)}</Badge>}</p><p className="text-xs text-muted"><span className="md:hidden">{ROLE_LABELS[user.role]} · </span><span className="break-all">{user.email}</span>{user.department && ` · ${user.department}`}</p></td>
                <td className="hidden md:table-cell py-3 pr-4 whitespace-nowrap">{ROLE_LABELS[user.role]}</td>
                <td className="hidden md:table-cell py-3 pr-4">{user.twoFactorEnabled ? <Badge tone="brand">On</Badge> : <span className="text-muted">Off</span>}</td>
                <td className="hidden md:table-cell py-3 pr-4 text-muted whitespace-nowrap">{user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}</td>
                <td className="py-3 text-right">
                  {user.id === me.id ? <span className="text-xs text-muted">You</span> : <>
                    {user.status === 'active' && <Button size="sm" variant="ghost" onClick={() => void reset(user)}>Reset link</Button>}
                    {user.role === 'candidate' && user.status === 'active' && <Button size="sm" variant="ghost" onClick={() => setPromoting(user)}>Make staff</Button>}
                    {user.role !== 'candidate' && user.status === 'active' && <Button size="sm" variant="ghost" onClick={() => setChanging({ user, patch: { role: user.role === 'hr_admin' ? 'panelist' : 'hr_admin' }, text: user.role === 'hr_admin' ? 'They lose access to identities, jobs and settings.' : 'They get full access, including identities and settings.' })}>Make {user.role === 'hr_admin' ? 'panelist' : 'HR admin'}</Button>}
                    <Button size="sm" variant="ghost" onClick={() => setChanging({ user, patch: { status: user.status === 'active' ? 'disabled' : 'active' }, text: user.status === 'active' ? 'They are signed out everywhere at once. Their past scores and decisions stay on record.' : 'They can sign in again.' })}>{user.status === 'active' ? 'Disable' : 'Enable'}</Button>
                  </>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>
      {promoting && <StaffAccessModal user={promoting} department={data.requests.find((request) => request.userId === promoting.id)?.department ?? ''} onDone={reload} onClose={() => setPromoting(null)} />}
      {inviting && <InviteModal onClose={() => setInviting(false)} onLink={(created) => { setInviting(false); setLink(created); void reload(); }} />}
      {link && <Modal title={link.title} onClose={() => setLink(null)}><p className="text-sm text-soft mb-4">Send this link privately. It works once, and it is only shown now.</p><CopyField value={link.url} label="Link" /></Modal>}
      {changing && <ConfirmModal title={`Change access for ${changing.user.name}?`} body={<p>{changing.text}</p>} confirmLabel="Confirm" danger={changing.patch.status === 'disabled'} onClose={() => setChanging(null)} onConfirm={async () => { await api('PATCH', `/admin/users/${changing.user.id}`, changing.patch); notify('Access updated.'); await reload(); }} />}
    </div>
  );
}

interface AuditEntry { id: number; at: string; actor: string; actorRole: string; action: string; target: string; detail: string; ip: string }
const AREAS = { '': 'Everything', auth: 'Sign-in', account: 'Accounts', pii: 'Identity reveals', application: 'Applications', scorecard: 'Scorecards', interview: 'Interviews', offer: 'Offers', job: 'Jobs', team: 'Team', export: 'Exports', settings: 'Settings', privacy: 'Privacy' };
const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in', 'auth.register': 'Registered',
  'export.audit': 'Exported audit log', 'export.pipeline': 'Exported candidates', 'export.backup': 'Downloaded backup',
};
const actionLabel = (action: string): string => {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const words = action.replace('pii.', 'identity ').replace(/^(auth|system)\./, '').replace(/[._]/g, ' ').replace('2fa', 'two-factor');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function AuditLog() {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [area, setArea] = useState('');
  const [page, setPage] = useState(0);
  const query = `q=${encodeURIComponent(term)}&area=${area}`;
  const { data, error, reload } = useApi<{ entries: AuditEntry[]; total: number; pageSize: number }>(`/admin/audit?${query}&page=${page}`);
  const { data: check } = useApi<{ ok: boolean; entries: number; brokenAt: number | null }>('/admin/audit/verify');
  const notify = useToast();
  useEffect(() => {
    const timer = setTimeout(() => { setTerm(search); setPage(0); }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  return (
    <div className="space-y-5">
      <PageHeader title="Audit log" description="Who did what, and when. Candidates are recorded without a name so the log cannot unblind them." actions={<Button variant="secondary" icon={Download} onClick={() => download('GET', `/admin/audit.csv?${query}`, 'audit.csv').catch((err: unknown) => notify(messageOf(err), 'error'))}>Export CSV</Button>} />
      {check && <Alert tone={check.ok ? 'success' : 'danger'}><span className="flex items-center gap-2 font-medium">{check.ok ? <ShieldCheck className="w-4 h-4" aria-hidden /> : <ShieldX className="w-4 h-4" aria-hidden />}{check.ok ? `Integrity verified: ${check.entries} entries, none altered or removed.` : `Integrity check failed near entry ${check.brokenAt}. The log was changed outside the application.`}</span></Alert>}
      <div className="flex flex-wrap gap-2.5">
        <input type="search" aria-label="Search the log" placeholder="Search person, candidate ID or detail" value={search} onChange={(event) => setSearch(event.target.value)} className="field flex-1 min-w-52" />
        <select aria-label="Area" value={area} onChange={(event) => { setArea(event.target.value); setPage(0); }} className="field w-auto!">{Object.entries(AREAS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      </div>
      {!data ? <Loading error={error} onRetry={reload} /> : (
        <Card>
          {data.entries.length === 0 ? <p className="text-sm text-muted">Nothing matches.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted border-b border-line">{['When', 'Who', 'Action', 'Details', 'IP address'].map((name) => <th key={name} className="py-2 pr-4 font-semibold">{name}</th>)}</tr></thead>
              <tbody className="divide-y divide-line-soft">{data.entries.map((entry) => <tr key={entry.id} className="align-top"><td className="py-2.5 pr-4 whitespace-nowrap text-muted">{formatDateTime(entry.at)}</td><td className="py-2.5 pr-4 whitespace-nowrap font-medium text-ink">{entry.actor}</td><td className="py-2.5 pr-4 whitespace-nowrap">{actionLabel(entry.action)}</td><td className="py-2.5 pr-4 text-soft min-w-52">{[entry.target, entry.detail].filter(Boolean).join(' · ')}</td><td className="py-2.5 font-mono text-xs text-muted">{entry.ip}</td></tr>)}</tbody>
            </table></div>
          )}
          <div className="flex items-center justify-between pt-4 text-sm text-muted"><span>{plural(data.total, 'entry').replace('entrys', 'entries')}</span><span className="flex gap-2"><Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</Button><Button size="sm" variant="secondary" disabled={(page + 1) * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Older</Button></span></div>
        </Card>
      )}
    </div>
  );
}

interface WorkspaceSettings { companyName: string; sessionIdleMinutes: number; piiPolicy: 'calibration' | 'any'; retentionDays: number; registrationOpen: boolean; minScorecards: number; announcement: string; announcementAudience: 'everyone' | 'staff' | 'candidates' }

function TemplateModal({ existing, onDone, onClose }: { existing?: MessageTemplate; onDone: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState({ name: existing?.name ?? '', body: existing?.body ?? '' });
  const { busy, error, fields, run } = useAction();
  const finish = (work: () => Promise<unknown>) => void run(async () => { await work(); await onDone(); onClose(); });
  return (
    <Modal title={existing ? 'Edit template' : 'New template'} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); finish(() => (existing ? api('PUT', `/admin/templates/${existing.id}`, form) : api('POST', '/admin/templates', form))); }}>
        {error && <Alert>{error}</Alert>}
        <Field label="Name" error={fields.name}><input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="field" /></Field>
        <Field label="Message" error={fields.body} hint="{role} and {company} are filled in for you."><textarea required rows={6} maxLength={2000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} className="field" /></Field>
        <ModalActions>{existing && <Button variant="ghost" disabled={busy} onClick={() => finish(() => api('DELETE', `/admin/templates/${existing.id}`))}>Delete</Button>}<Button type="submit" busy={busy}>Save template</Button></ModalActions>
      </form>
    </Modal>
  );
}

function Templates() {
  const { data, error, reload } = useApi<{ templates: MessageTemplate[] }>('/admin/templates');
  const [editing, setEditing] = useState<MessageTemplate | 'new' | null>(null);
  return (
    <Card title="Message templates" description="Ready-made messages for the candidate conversation." actions={<Button size="sm" variant="secondary" icon={Plus} onClick={() => setEditing('new')}>Add</Button>}>
      {!data ? <Loading error={error} onRetry={reload} /> : data.templates.length === 0 ? <p className="text-sm text-muted">No templates yet.</p> : (
        <ul className="divide-y divide-line-soft -my-3">{data.templates.map((template) => <li key={template.id} className="py-3 flex items-center justify-between gap-3 text-sm"><span className="min-w-0"><span className="font-medium text-ink">{template.name}</span><span className="block text-xs text-muted truncate">{template.body}</span></span><Button size="sm" variant="ghost" onClick={() => setEditing(template)}>Edit</Button></li>)}</ul>
      )}
      {editing && <TemplateModal existing={editing === 'new' ? undefined : editing} onDone={reload} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function SettingsForm({ initial, retentionDue, reload }: { initial: WorkspaceSettings; retentionDue: number; reload: () => Promise<void> }) {
  const { refreshMeta } = useSession();
  const [form, setForm] = useState(initial);
  const [erasing, setErasing] = useState(false);
  const [password, setPassword] = useState('');
  const save = useAction();
  const backup = useAction();
  const notify = useToast();
  const number = (key: 'sessionIdleMinutes' | 'retentionDays' | 'minScorecards', min: number, max: number) => ({ type: 'number', required: true, min, max, value: form[key], onChange: (event: { target: { valueAsNumber: number } }) => setForm({ ...form, [key]: event.target.valueAsNumber || 0 }), className: 'field' });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save.run(async () => { await api('PUT', '/admin/settings', form); await Promise.all([refreshMeta(), reload()]); notify('Settings saved.'); });
  };
  return (
    <div className="space-y-5 max-w-3xl">
      <PageHeader title="Settings" />
      <form onSubmit={submit} className="space-y-5">
        <Card title="Workspace"><div className="grid sm:grid-cols-2 gap-4">
          <Field label="Company name" error={save.fields.companyName}><input required value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} className="field" /></Field>
          <Field label="Candidate registration"><select value={String(form.registrationOpen)} onChange={(event) => setForm({ ...form, registrationOpen: event.target.value === 'true' })} className="field"><option value="true">Open</option><option value="false">Closed</option></select></Field>
        </div></Card>
        <Card title="Announcement" description="Shown at the top of the workspace until each person dismisses it."><div className="grid sm:grid-cols-[2fr_1fr] gap-4">
          <Field label="Message" error={save.fields.announcement} hint="Leave empty for none"><input maxLength={240} value={form.announcement} onChange={(event) => setForm({ ...form, announcement: event.target.value })} className="field" /></Field>
          <Field label="Who sees it"><select value={form.announcementAudience} onChange={(event) => setForm({ ...form, announcementAudience: event.target.value as WorkspaceSettings['announcementAudience'] })} className="field"><option value="everyone">Everyone</option><option value="staff">Staff</option><option value="candidates">Candidates</option></select></Field>
        </div></Card>
        <Card title="Fairness and security"><div className="grid sm:grid-cols-2 gap-4">
          <Field label="When can HR reveal identity?" hint="Every reveal needs a reason and is logged"><select value={form.piiPolicy} onChange={(event) => setForm({ ...form, piiPolicy: event.target.value as WorkspaceSettings['piiPolicy'] })} className="field"><option value="calibration">After panel scoring (recommended)</option><option value="any">At any stage</option></select></Field>
          <Field label="Scorecards needed before an offer" error={save.fields.minScorecards}><input {...number('minScorecards', 1, 8)} /></Field>
          <Field label="Sign out after inactivity (minutes)" error={save.fields.sessionIdleMinutes}><input {...number('sessionIdleMinutes', 5, 480)} /></Field>
          <Field label="Erase identities after (days)" hint="For declined and withdrawn candidates. 0 turns this off." error={save.fields.retentionDays}><input {...number('retentionDays', 0, 3650)} /></Field>
        </div></Card>
        {save.error && <Alert>{save.error}</Alert>}
        <Button type="submit" busy={save.busy}>Save settings</Button>
      </form>
      <Templates />
      {initial.retentionDays > 0 && <Card title="Data retention" description={`${plural(retentionDue, 'identity record')} older than ${initial.retentionDays} days.`}><p className="text-sm text-soft mb-4">Erasing removes names, contacts, messages and free text for good. Anonymous decisions and scores are kept.</p><Button variant="danger" disabled={retentionDue === 0} onClick={() => setErasing(true)}>Erase now</Button></Card>}
      <Card title="Backup" description="A full copy of the database. Identities stay encrypted; keep MERITGATE_KEY somewhere separate to restore them.">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); void backup.run(async () => { await download('POST', '/admin/backup', 'meritgate-backup.db', { password }); setPassword(''); }); }}>
          <Field label="Confirm your password" className="flex-1 min-w-52"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field><Button type="submit" variant="secondary" icon={Database} busy={backup.busy}>Download backup</Button>
        </form>
        {backup.error && <div className="mt-4"><Alert>{backup.error}</Alert></div>}
      </Card>
      {erasing && <ConfirmModal title={`Erase ${plural(retentionDue, 'identity record')}?`} body={<p>This cannot be undone.</p>} confirmLabel="Erase permanently" danger onClose={() => setErasing(false)} onConfirm={async () => { const { erased } = await api<{ erased: number }>('POST', '/admin/retention', { confirm: true }); notify(`${plural(erased, 'record')} erased.`); await reload(); }} />}
    </div>
  );
}

export function SettingsPage() {
  const { data, error, reload } = useApi<{ settings: WorkspaceSettings; retentionDue: number }>('/admin/settings');
  return data ? <SettingsForm initial={data.settings} retentionDue={data.retentionDue} reload={reload} /> : <Loading error={error} onRetry={reload} />;
}

import { Download, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { api, download, messageOf } from '../lib/api.ts';
import { formatDate, timeAgo } from '../lib/format.ts';
import { navigate } from '../lib/router.tsx';
import { useSession, useUser } from '../lib/session.tsx';
import { useApi } from '../lib/useApi.ts';
import { deviceName } from '../shared/device.ts';
import type { SessionUser } from '../types/ats.ts';
import { Alert, Badge, Button, Card, Field, Loading, Modal, ModalActions, PageHeader, useAction, useToast } from '../ui/kit.tsx';
import { PasswordInput, PasswordStrength } from './Auth.tsx';

function Profile() {
  const user = useUser();
  const { setUser } = useSession();
  const [form, setForm] = useState({ name: user.name, phone: user.phone, university: user.university, graduationYear: user.graduationYear });
  const { busy, error, fields, run } = useAction();
  const notify = useToast();
  const input = (key: keyof typeof form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }), className: 'field' });
  return (
    <Card title="Profile" description={`${user.email} · joined ${formatDate(user.createdAt)}`}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { setUser((await api<{ user: SessionUser }>('PATCH', '/account/profile', form)).user); notify('Profile saved.'); }); }}>
        {error && <Alert>{error}</Alert>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full name" error={fields.name}><input required autoComplete="name" {...input('name')} /></Field>
          {user.role === 'candidate' && <>
            <Field label="Phone"><input autoComplete="tel" {...input('phone')} /></Field>
            <Field label="Institution"><input {...input('university')} /></Field>
            <Field label="Graduation year" error={fields.graduationYear}><input inputMode="numeric" maxLength={4} {...input('graduationYear')} /></Field>
          </>}
        </div>
        {user.role === 'candidate' && <p className="text-xs text-muted">Used to fill in new applications. Applications you already sent do not change.</p>}
        <Button type="submit" busy={busy}>Save profile</Button>
      </form>
    </Card>
  );
}

function ChangePassword() {
  const user = useUser();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, run } = useAction();
  const notify = useToast();
  return (
    <Card title="Password" description="Changing it signs you out on every other device.">
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', '/account/password', { current, next }); setCurrent(''); setNext(''); notify('Password changed.'); }); }}>
        {error && <Alert>{error}</Alert>}
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Current password"><PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" /></Field>
          <Field label="New password"><PasswordInput value={next} onChange={setNext} autoComplete="new-password" /></Field>
        </div>
        <PasswordStrength password={next} email={user.email} name={user.name} />
        <Button type="submit" busy={busy}>Change password</Button>
      </form>
    </Card>
  );
}

function TwoFactor() {
  const user = useUser();
  const { setUser } = useSession();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [disabling, setDisabling] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run, setError } = useAction();
  const notify = useToast();
  return (
    <Card title="Two-factor sign-in" description="Asks for a code from your phone as well as your password." actions={<Badge tone={user.twoFactorEnabled ? 'brand' : 'warn'}>{user.twoFactorEnabled ? 'On' : 'Off'}</Badge>}>
      {error && !disabling && <div className="mb-4"><Alert>{error}</Alert></div>}
      {codes ? (
        <div className="space-y-4">
          <Alert tone="warn">Save these recovery codes now. Each works once if you lose your phone, and they are not shown again.</Alert>
          <ul className="grid grid-cols-2 gap-2 font-mono text-sm text-ink">{codes.map((entry) => <li key={entry} className="bg-sunken rounded-lg px-3 py-2 text-center">{entry}</li>)}</ul>
          <Button onClick={() => setCodes(null)}>I have saved them</Button>
        </div>
      ) : user.twoFactorEnabled ? <Button variant="secondary" onClick={() => { setPassword(''); setError(null); setDisabling(true); }}>Turn off</Button> : setup ? (
        <form className="flex flex-wrap gap-6 items-start" onSubmit={(event) => { event.preventDefault(); void run(async () => { setCodes((await api<{ recoveryCodes: string[] }>('POST', '/account/2fa/enable', { code })).recoveryCodes); setSetup(null); setCode(''); setUser({ ...user, twoFactorEnabled: true }); }); }}>
          <img src={setup.qr} width={180} height={180} alt="QR code for your authenticator app" className="rounded-xl border border-line bg-white" />
          <div className="flex-1 min-w-56 space-y-4 text-sm text-soft">
            <p>Scan with Google Authenticator, Microsoft Authenticator or similar. Cannot scan? Enter this key: <span className="font-mono text-xs break-all text-ink">{setup.secret}</span></p>
            <Field label="6-digit code"><input required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} className="field font-mono tracking-widest" /></Field>
            <Button type="submit" busy={busy}>Turn on</Button>
          </div>
        </form>
      ) : <Button icon={ShieldCheck} busy={busy} onClick={() => void run(async () => setSetup(await api('POST', '/account/2fa/setup')))}>Set up</Button>}
      {disabling && (
        <Modal title="Turn off two-factor sign-in?" onClose={() => setDisabling(false)}>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', '/account/2fa/disable', { password }); setUser({ ...user, twoFactorEnabled: false }); setDisabling(false); notify('Two-factor sign-in is off.'); }); }}>
            {error && <Alert>{error}</Alert>}
            <p className="text-sm text-soft">Your account will be protected by your password only.</p>
            <Field label="Confirm your password"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
            <ModalActions><Button variant="secondary" onClick={() => setDisabling(false)}>Cancel</Button><Button type="submit" variant="danger" busy={busy}>Turn off</Button></ModalActions>
          </form>
        </Modal>
      )}
    </Card>
  );
}

interface DeviceSession { id: string; userAgent: string; ip: string; lastSeenAt: string; current: boolean }

function Sessions() {
  const { data, error, reload } = useApi<{ sessions: DeviceSession[] }>('/account/sessions');
  const notify = useToast();
  const attempt = (work: Promise<unknown>) => work.then(reload).catch((err: unknown) => notify(messageOf(err), 'error'));
  return (
    <Card title="Where you are signed in" actions={data && data.sessions.length > 1 && <Button size="sm" variant="secondary" onClick={() => void attempt(api('POST', '/account/sessions/revoke-others'))}>Sign out all others</Button>}>
      {!data ? <Loading error={error} onRetry={reload} /> : (
        <ul className="divide-y divide-line-soft -my-3">{data.sessions.map((session) => <li key={session.id} className="py-3 flex items-center gap-3 text-sm"><MonitorSmartphone className="w-5 h-5 text-muted shrink-0" aria-hidden /><div className="flex-1 min-w-0"><p className="font-medium text-ink">{deviceName(session.userAgent)} {session.current && <Badge tone="brand">This device</Badge>}</p><p className="text-xs text-muted">{session.ip} · active {timeAgo(session.lastSeenAt)}</p></div>{!session.current && <Button size="sm" variant="ghost" onClick={() => void attempt(api('DELETE', `/account/sessions/${session.id}`))}>Sign out</Button>}</li>)}</ul>
      )}
    </Card>
  );
}

function YourData() {
  const user = useUser();
  const { setUser } = useSession();
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction();
  const notify = useToast();
  return (
    <Card title="Your data">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={Download} onClick={() => download('GET', '/account/export', 'my-data.json').catch((err: unknown) => notify(messageOf(err), 'error'))}>Download my data</Button>
        {user.role === 'candidate' && <Button variant="danger" onClick={() => setDeleting(true)}>Delete my account</Button>}
      </div>
      {deleting && (
        <Modal title="Delete your account?" onClose={() => setDeleting(false)}>
          <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', '/account/delete', { password }); setUser(null); navigate('/'); notify('Your account was deleted.'); }); }}>
            {error && <Alert>{error}</Alert>}
            <p className="text-sm text-soft">Open applications are withdrawn, and your name, contacts, messages and application text are erased. Only anonymous scores and decisions remain. This cannot be undone.</p>
            <Field label="Confirm your password"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
            <ModalActions><Button variant="secondary" onClick={() => setDeleting(false)}>Cancel</Button><Button type="submit" variant="danger" busy={busy}>Delete account</Button></ModalActions>
          </form>
        </Modal>
      )}
    </Card>
  );
}

export function Account() {
  return <div className="space-y-5 max-w-3xl"><PageHeader title="My account" /><Profile /><ChangePassword /><TwoFactor /><Sessions /><YourData /></div>;
}

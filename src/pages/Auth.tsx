import { CheckCircle2, Eye, EyeOff, KeyRound, Sparkles, UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api.ts';
import { Link, navigate, safeNext, useQueryString } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';
import { passwordProblems, ROLE_LABELS } from '../shared/workflow.ts';
import type { SessionUser, UserRole } from '../types/ats.ts';
import { Alert, Button, Field, Loading, useAction, useToast } from '../ui/kit.tsx';
import { prefersStill, ScrambleText } from '../ui/motion.tsx';
import { PublicLayout } from './PublicLayout.tsx';

function AuthCard({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <PublicLayout>
      <main className="animate-page max-w-md mx-auto px-5 py-12 sm:py-16">
        <div className="bg-surface border border-line rounded-3xl p-7 sm:p-8 shadow-sm">
          <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
          {description && <p className="text-sm text-muted mt-1.5">{description}</p>}
          <div className="mt-6 space-y-4">{children}</div>
        </div>
        {footer && <div className="text-sm text-muted text-center mt-5">{footer}</div>}
      </main>
    </PublicLayout>
  );
}

export function PasswordInput({ value, onChange, autoComplete, ...rest }: {
  value: string; onChange: (value: string) => void; autoComplete: 'current-password' | 'new-password'; id?: string;
}) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...rest} type={visible ? 'text' : 'password'} required maxLength={128} autoComplete={autoComplete} value={value} onChange={(event) => onChange(event.target.value)} className="field pr-11!" />
      <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-muted hover:text-ink">
        <Icon className="w-4 h-4" aria-hidden />
      </button>
    </div>
  );
}

const RULES = 5;
export function PasswordStrength({ password, email = '', name = '' }: { password: string; email?: string; name?: string }) {
  if (!password) return <p className="text-xs text-muted">Use 10 or more characters with upper and lower case letters and a number.</p>;
  const problems = passwordProblems(password, email, name);
  const passed = Math.max(0, RULES - problems.length);
  return (
    <div aria-live="polite">
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: RULES }, (_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < passed ? (problems.length ? 'bg-amber-500' : 'bg-mark') : 'bg-sunken'}`} />)}
      </div>
      <p className={`text-xs mt-1.5 ${problems.length ? 'text-warn' : 'text-brand'}`}>{problems.length ? problems.join(' · ') : 'Strong enough'}</p>
    </div>
  );
}

const POINTS = ['One place for jobs, interviews and decisions', 'The same questions and scoring for everyone', 'Every decision leaves a written reason'];

const IDENTITY = [
  ['Name', 'Ayesha Noor', 'CAND-53012'], ['Email', 'ayesha@mail.example', 'hidden until scored'], ['School', 'Example University', 'hidden until scored'],
];

/** Shows the product's core idea: identity disappears, skill evidence stays. */
function BlindingDemo() {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    if (prefersStill()) return;
    const timer = setInterval(() => setHidden((current) => !current), 3200);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="rounded-2xl border border-zinc-700/80 bg-zinc-900/80 p-5 font-mono text-xs">
      <div className="flex items-center justify-between mb-4 font-sans">
        <span className="text-zinc-400">What reviewers see</span>
        <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-semibold transition-colors duration-500 ${hidden ? 'bg-emerald-950 text-emerald-300' : 'bg-zinc-800 text-zinc-300'}`}>
          {hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}{hidden ? 'Blinded' : 'Original'}
        </span>
      </div>
      <dl className="space-y-2.5">
        {IDENTITY.map(([label, real, masked]) => (
          <div key={label} className="flex gap-4"><dt className="w-14 text-zinc-400">{label}</dt><dd><ScrambleText text={hidden ? masked : real} className={`transition-colors duration-500 ${hidden ? 'text-emerald-300' : 'text-zinc-100'}`} /></dd></div>
        ))}
        <div className="flex gap-4"><dt className="w-14 text-zinc-400">Skills</dt><dd className="text-zinc-100">SQL, Python, Tableau</dd></div>
      </dl>
    </div>
  );
}

function SplitAuth({ title, description, children, footer }: { title: string; description: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <PublicLayout>
      <main className="max-w-[1040px] mx-auto px-5 sm:px-8 py-10 sm:py-14 grid gap-8 lg:grid-cols-[1fr_1.05fr] items-stretch">
        <aside aria-hidden className="hidden lg:flex relative overflow-hidden rounded-3xl bg-[#111113] border border-zinc-800 text-white p-9 flex-col justify-between gap-10">
          <div className="absolute -top-24 -right-24 w-80 h-80 rounded-full bg-emerald-600/25 blur-3xl animate-aura-drift" />
          <div className="relative stagger">
            <h2 className="font-display text-3xl font-bold leading-tight">Hire on evidence, not on names.</h2>
            {POINTS.map((point) => <p key={point} className="flex items-center gap-2.5 text-sm text-zinc-300 mt-4"><CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />{point}</p>)}
          </div>
          <div className="relative"><BlindingDemo /></div>
        </aside>
        <div className="w-full max-w-md mx-auto self-center animate-page">
          <div className="bg-surface border border-line rounded-3xl p-7 sm:p-8 shadow-sm">
            <h1 className="font-display text-2xl font-bold text-ink">{title}</h1>
            <p className="text-sm text-muted mt-1.5">{description}</p>
            <div className="mt-6 space-y-4">{children}</div>
          </div>
          {footer && <div className="text-sm text-muted text-center mt-5">{footer}</div>}
        </div>
      </main>
    </PublicLayout>
  );
}

const ErrorNote = ({ error }: { error: string | null }) => (error ? <div key={error} className="animate-shake"><Alert>{error}</Alert></div> : null);
const textLink = 'font-semibold text-brand hover:underline';

export function Login() {
  const { setUser, meta, refreshMeta } = useSession();
  const params = useQueryString();
  const next = safeNext(params);
  const { busy, error, run, setError } = useAction();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState('');

  // Someone may have finished setup or loaded demo data since this tab was opened.
  useEffect(() => void refreshMeta().catch(() => {}), [refreshMeta]);

  /** The account's own role decides which workspace /app shows. */
  const finish = (user: SessionUser) => {
    setUser(user);
    navigate(next, true);
  };
  const signIn = (credentials: { email: string; password: string }) =>
    run(async () => {
      const reply = await api<{ user?: SessionUser; challenge?: string }>('POST', '/auth/login', { ...credentials, remember });
      if (reply.challenge) setChallenge(reply.challenge);
      else if (reply.user) finish(reply.user);
    });

  if (meta.needsSetup) return <FirstRun />;
  if (challenge) {
    return (
      <SplitAuth title="Two-factor check" description="Enter the 6-digit code from your authenticator app, or one of your recovery codes.">
        <form onSubmit={(event) => { event.preventDefault(); void run(async () => finish((await api<{ user: SessionUser }>('POST', '/auth/2fa', { challenge, code })).user)); }} className="space-y-4">
          <ErrorNote error={error} />
          <Field label="Code"><input autoFocus required autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value)} className="field font-mono tracking-widest text-center" /></Field>
          <Button type="submit" busy={busy} className="w-full">Verify</Button>
          <Button variant="ghost" className="w-full" onClick={() => { setChallenge(null); setCode(''); setError(null); }}>Back</Button>
        </form>
      </SplitAuth>
    );
  }
  return (
    <SplitAuth title="Sign in" description="Your workspace opens automatically after you sign in.">
      {params.has('ended') && !error && <Alert tone="info">Your session ended. Please sign in again.</Alert>}
      <form onSubmit={(event) => { event.preventDefault(); void signIn({ email, password }); }} className="space-y-4">
        <ErrorNote error={error} />
        <Field label="Email"><input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="field" /></Field>
        <Field label="Password"><PasswordInput value={password} onChange={setPassword} autoComplete="current-password" /></Field>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm whitespace-nowrap">
          <label className="flex items-center gap-2 text-soft"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="accent-emerald-700" />Keep me signed in</label>
          <Link to="/forgot" className={textLink}>Forgot password?</Link>
        </div>
        <Button type="submit" busy={busy} className="btn-sheen w-full">Sign in</Button>
      </form>
      <div className="border-t border-line pt-5 space-y-3">
        <p className="text-sm text-muted text-center">New here?</p>
        <Button variant="secondary" icon={UserPlus} className="w-full" onClick={() => navigate(`/register${window.location.search}`)}>Register</Button>
      </div>
    </SplitAuth>
  );
}

/** Shown instead of the sign-in form until the workspace has its first HR admin. */
function FirstRun() {
  const { setUser, meta } = useSession();
  const [form, setForm] = useState({ companyName: '', name: '', email: '', password: '', code: '' });
  const { busy, error, fields, run } = useAction();
  const demo = useAction();
  const notify = useToast();
  const input = (key: 'companyName' | 'name' | 'email' | 'code') => ({ required: true, value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }), className: 'field' });
  return (
    <SplitAuth title="Set up your workspace" description="Create the first HR account. You can invite colleagues afterwards.">
      <form
        className="space-y-4"
        onSubmit={(event) => { event.preventDefault(); void run(async () => { const { user } = await api<{ user: SessionUser }>('POST', '/auth/setup', form); setUser(user); navigate('/app', true); }); }}
      >
        <ErrorNote error={error} />
        {meta.setupCodeRequired && <Field label="Setup code" error={fields.code} hint="Printed in the server log when it started"><input autoComplete="off" {...input('code')} /></Field>}
        <Field label="Company name" error={fields.companyName}><input autoComplete="organization" {...input('companyName')} /></Field>
        <Field label="Your full name" error={fields.name}><input autoComplete="name" {...input('name')} /></Field>
        <Field label="Work email" error={fields.email}><input type="email" autoComplete="username" {...input('email')} /></Field>
        <Field label="Password"><PasswordInput value={form.password} onChange={(password) => setForm({ ...form, password })} autoComplete="new-password" /></Field>
        <PasswordStrength password={form.password} email={form.email} name={form.name} />
        <Button type="submit" busy={busy} className="btn-sheen w-full">Create HR account</Button>
      </form>
      {meta.canLoadDemo && (
        <div className="border-t border-line pt-4 space-y-3">
          <ErrorNote error={demo.error} />
          <Button variant="secondary" icon={Sparkles} busy={demo.busy} className="w-full" onClick={() => void demo.run(async () => { setUser((await api<{ user: SessionUser }>('POST', '/auth/demo')).user); navigate('/app', true); notify('Demo data is ready.'); })}>Explore with demo data instead</Button>
        </div>
      )}
    </SplitAuth>
  );
}

export function Register() {
  const { setUser, meta } = useSession();
  const next = safeNext(useQueryString());
  const { busy, error, fields, run } = useAction();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isStaff, setIsStaff] = useState(false);
  const [department, setDepartment] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      setUser((await api<{ user: SessionUser }>('POST', '/auth/register', { name, email, password, staffDepartment: isStaff ? department : undefined })).user);
      navigate(isStaff ? '/app' : next, true);
    });
  };
  const signIn = <>Already registered? <Link to={`/login${window.location.search}`} className={textLink}>Sign in</Link></>;
  if (!meta.registrationOpen) {
    return <AuthCard title="Registration is closed" description="New accounts are not being accepted right now. If you work here, ask HR for an invitation." footer={signIn}><Button variant="secondary" onClick={() => navigate('/careers')}>See open roles</Button></AuthCard>;
  }
  return (
    <SplitAuth title="Register" description="One account for everyone. It takes a minute." footer={signIn}>
      <form onSubmit={submit} className="space-y-4">
        <ErrorNote error={error} />
        <Field label="Full name" error={fields.name}><input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="field" /></Field>
        <Field label="Email" error={fields.email}><input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="field" /></Field>
        <Field label="Password"><PasswordInput value={password} onChange={setPassword} autoComplete="new-password" /></Field>
        <PasswordStrength password={password} email={email} name={name} />
        <label className="flex items-start gap-2.5 text-sm text-soft"><input type="checkbox" checked={isStaff} onChange={(event) => setIsStaff(event.target.checked)} className="mt-1 accent-emerald-700" />I work at {meta.companyName} and need staff access</label>
        {isStaff && (
          <div className="animate-page">
            <Field label="Department" error={fields.staffDepartment} hint="HR approves your access and chooses your role."><input required value={department} onChange={(event) => setDepartment(event.target.value)} className="field" /></Field>
          </div>
        )}
        <Button type="submit" busy={busy} className="btn-sheen w-full">Register</Button>
      </form>
    </SplitAuth>
  );
}

export function Forgot() {
  const { busy, error, run } = useAction();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const back = <Link to="/login" className="font-semibold text-brand hover:underline">Back to sign in</Link>;
  if (sent) {
    return (
      <AuthCard title="Request received" footer={back}>
        <p className="text-sm text-soft">If that email has an account, an HR administrator has been asked to send you a private reset link. It works once and expires after two hours.</p>
        <p className="text-sm text-muted">Are you the only HR admin? Whoever runs the server can use <code>npm run reset-password</code>.</p>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset your password" description="We will ask an HR administrator to send you a reset link." footer={back}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', '/auth/forgot', { email }); setSent(true); }); }}>
        {error && <Alert>{error}</Alert>}
        <Field label="Email"><input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className="field" /></Field>
        <Button type="submit" busy={busy} className="w-full">Request reset link</Button>
      </form>
    </AuthCard>
  );
}

/** Opens invitation and password-reset links. */
export function RedeemLink() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [link, setLink] = useState<{ kind: 'invite' | 'reset'; email: string; role: UserRole | null } | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const loading = useAction();
  const { busy, error, fields, run } = useAction();
  useEffect(() => {
    void loading.run(async () => setLink(await api('POST', '/auth/link', { token })));
  }, [token, loading.run]);

  if (done) {
    return <AuthCard title="All set" description="Your password has been saved."><Button className="w-full" onClick={() => navigate('/login')}>Sign in</Button></AuthCard>;
  }
  if (!link) {
    return <AuthCard title={loading.error ? 'Link not valid' : 'Checking your link'}>{loading.error ? <Alert>{loading.error} Ask your HR administrator for a new one.</Alert> : <Loading error={null} />}</AuthCard>;
  }
  const invited = link.kind === 'invite';
  return (
    <AuthCard title={invited ? 'Join the workspace' : 'Choose a new password'} description={invited && link.role ? `${link.email} · ${ROLE_LABELS[link.role]}` : link.email}>
      <form
        className="space-y-4"
        onSubmit={(event) => { event.preventDefault(); void run(async () => { await api('POST', '/auth/redeem', { token, name, password }); setDone(true); }); }}
      >
        {error && <Alert>{error}</Alert>}
        <input type="hidden" autoComplete="username" value={link.email} readOnly />
        {invited && <Field label="Full name" error={fields.name}><input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="field" /></Field>}
        <Field label="Password"><PasswordInput value={password} onChange={setPassword} autoComplete="new-password" /></Field>
        <PasswordStrength password={password} email={link.email} name={name} />
        <Button type="submit" busy={busy} icon={KeyRound} className="w-full">{invited ? 'Create account' : 'Save password'}</Button>
      </form>
    </AuthCard>
  );
}

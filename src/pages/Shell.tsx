import {
  BarChart3, Bell, BookOpen, Briefcase, CalendarDays, ClipboardCheck, FileCheck2, FilePlus2, FileText, LayoutDashboard,
  Keyboard, LogOut, Megaphone, Menu, Moon, ScrollText, Search, Settings, Sun, UserCog, Users, UsersRound, X, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { api, messageOf } from '../lib/api.ts';
import { timeAgo } from '../lib/format.ts';
import { Link, navigate, usePath } from '../lib/router.tsx';
import { useSession, useUser } from '../lib/session.tsx';
import { ROLE_LABELS } from '../shared/workflow.ts';
import type { AppNotification, UserRole } from '../types/ats.ts';
import { Button, IconButton, Modal, useToast } from '../ui/kit.tsx';
import { useSlidingHighlight } from '../ui/motion.tsx';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Pressed after G to jump here. */
  hotkey: string;
}

const NAV: Record<UserRole, { heading: string; items: NavItem[] }[]> = {
  hr_admin: [
    {
      heading: 'Hiring',
      items: [
        { to: '/app', label: 'Dashboard', icon: LayoutDashboard, hotkey: 'd' },
        { to: '/app/candidates', label: 'Candidates', icon: Users, hotkey: 'c' },
        { to: '/app/intake', label: 'Add a CV', icon: FilePlus2, hotkey: 'v' },
        { to: '/app/jobs', label: 'Jobs', icon: Briefcase, hotkey: 'j' },
        { to: '/app/interviews', label: 'Interviews', icon: CalendarDays, hotkey: 'i' },
        { to: '/app/scoring', label: 'My scoring', icon: ClipboardCheck, hotkey: 's' },
        { to: '/app/analytics', label: 'Analytics', icon: BarChart3, hotkey: 'n' },
      ],
    },
    {
      heading: 'Administration',
      items: [
        { to: '/app/team', label: 'Team and access', icon: UsersRound, hotkey: 't' },
        { to: '/app/audit', label: 'Audit log', icon: ScrollText, hotkey: 'l' },
        { to: '/app/settings', label: 'Settings', icon: Settings, hotkey: 'e' },
        { to: '/app/methodology', label: 'Methodology', icon: BookOpen, hotkey: 'm' },
      ],
    },
  ],
  panelist: [
    {
      heading: 'Interviews',
      items: [
        { to: '/app', label: 'My scoring', icon: ClipboardCheck, hotkey: 's' },
        { to: '/app/interviews', label: 'Schedule', icon: CalendarDays, hotkey: 'i' },
        { to: '/app/methodology', label: 'Methodology', icon: BookOpen, hotkey: 'm' },
      ],
    },
  ],
  candidate: [
    {
      heading: 'My job search',
      items: [
        { to: '/app', label: 'My applications', icon: FileText, hotkey: 'd' },
        { to: '/app/jobs', label: 'Find roles', icon: Briefcase, hotkey: 'j' },
        { to: '/app/interviews', label: 'Interviews', icon: CalendarDays, hotkey: 'i' },
        { to: '/app/resume-checker', label: 'Resume checker', icon: FileCheck2, hotkey: 'r' },
      ],
    },
  ],
};

const POLL_MS = 60_000;

function Notifications() {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePath();
  const unread = items.filter((item) => !item.read).length;

  useEffect(() => {
    const load = (background: boolean) =>
      api<{ notifications: AppNotification[] }>('GET', '/account/notifications', undefined, background)
        .then((reply) => setItems(reply.notifications))
        .catch(() => {}); // The bell is secondary; pages report their own connection errors.
    void load(false);
    const timer = setInterval(() => void load(true), POLL_MS);
    return () => clearInterval(timer);
  }, [path]);

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
    };
  }, [open]);

  const markRead = async () => {
    await api('POST', '/account/notifications/read');
    setItems((current) => current.map((item) => ({ ...item, read: true })));
  };
  return (
    <div ref={box} className="relative">
      <span key={unread} className={unread ? 'animate-bell' : 'inline-block'}><IconButton label={unread ? `Notifications, ${unread} unread` : 'Notifications'} icon={Bell} aria-expanded={open} onClick={() => setOpen(!open)} /></span>
      {unread > 0 && <span aria-hidden className="absolute top-0.5 right-0.5 min-w-4 h-4 px-1 rounded-full bg-rose-700 text-white text-[10px] font-bold flex items-center justify-center pointer-events-none">{unread}</span>}
      {open && (
        <div className="animate-scale-fade-in origin-top-right absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-surface border border-line rounded-2xl shadow-xl z-40">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line">
            <p className="font-display font-bold text-ink text-sm">Notifications</p>
            {unread > 0 && <button type="button" onClick={() => void markRead()} className="text-xs font-semibold text-brand hover:underline">Mark all read</button>}
          </div>
          {items.length === 0 ? <p className="px-4 py-8 text-sm text-muted text-center">Nothing yet.</p> : (
            <ul className="max-h-96 overflow-y-auto divide-y divide-line-soft">
              {items.map((item) => (
                <li key={item.id}>
                  <Link to={item.link} onClick={() => setOpen(false)} className="block px-4 py-3 hover:bg-hover">
                    <span className="flex items-center gap-2 text-sm font-semibold text-ink">{!item.read && <span className="w-2 h-2 rounded-full bg-mark shrink-0" aria-label="Unread" />}{item.title}</span>
                    <span className="block text-xs text-soft mt-0.5">{item.body}</span>
                    <span className="block text-xs text-muted mt-1">{timeAgo(item.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

interface SearchReply {
  candidates: { id: string; blindCode: string; jobTitle: string; stage: string }[];
  jobs: { id: string; title: string; department: string }[];
}

function CommandPalette({ pages, searchable, onClose }: { pages: NavItem[]; searchable: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<SearchReply>({ candidates: [], jobs: [] });
  const [selected, setSelected] = useState(0);
  const term = query.trim().toLowerCase();

  useEffect(() => {
    if (!searchable || term.length < 2) {
      setFound({ candidates: [], jobs: [] });
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      api<SearchReply>('GET', `/search?q=${encodeURIComponent(term)}`)
        .then((reply) => { if (current) setFound(reply); })
        .catch(() => { if (current) setFound({ candidates: [], jobs: [] }); });
    }, 180);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [term, searchable]);

  const results = [
    ...pages.filter((page) => page.label.toLowerCase().includes(term)).map((page) => ({ to: page.to, title: page.label, note: 'Page' })),
    ...found.candidates.map((item) => ({ to: `/app/candidates/${item.id}`, title: item.blindCode, note: `${item.jobTitle} · ${item.stage}` })),
    ...found.jobs.map((item) => ({ to: `/app/jobs/${item.id}`, title: item.title, note: item.department })),
  ];
  const active = Math.min(selected, results.length - 1);
  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setSelected(Math.max(0, Math.min(results.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && results[active]) {
      go(results[active].to);
    }
  };
  return (
    <Modal title="Search" onClose={onClose}>
      <input
        autoFocus type="search" aria-label="Search" placeholder={searchable ? 'Candidate ID, skill, tag, job or page' : 'Go to a page'} className="field"
        value={query} onChange={(event) => { setQuery(event.target.value); setSelected(0); }} onKeyDown={onKeyDown}
      />
      <ul className="mt-3 max-h-80 overflow-y-auto">
        {results.map((result, index) => (
          <li key={result.to}>
            <button type="button" onMouseMove={() => setSelected(index)} onClick={() => go(result.to)} className={`w-full flex justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${index === active ? 'bg-sunken' : ''}`}>
              <span className="font-semibold text-ink">{result.title}</span><span className="text-muted text-xs self-center truncate">{result.note}</span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-6 text-sm text-muted text-center">No matches</li>}
      </ul>
    </Modal>
  );
}

function NavLink({ item, path }: { item: NavItem; path: string }) {
  const active = item.to === '/app' ? path === '/app' : path === item.to || path.startsWith(`${item.to}/`);
  return (
    <Link to={item.to} data-active={active} aria-current={active ? 'page' : undefined} className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${active ? 'text-white font-semibold' : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'}`}>
      <item.icon className="w-4 h-4 shrink-0" aria-hidden />{item.label}
    </Link>
  );
}

const DISMISSED_KEY = 'meritgate-announcement-read';

function Announcement({ text }: { text: string }) {
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(DISMISSED_KEY));
  if (!text || dismissed === text) return null;
  return (
    <div role="status" className="animate-page no-print bg-info-soft text-info px-4 sm:px-8 py-2.5 flex items-start gap-2.5 text-sm">
      <Megaphone className="w-4 h-4 mt-0.5 shrink-0" aria-hidden /><p className="flex-1">{text}</p>
      <button type="button" aria-label="Dismiss announcement" onClick={() => { localStorage.setItem(DISMISSED_KEY, text); setDismissed(text); }}><X className="w-4 h-4 mt-0.5" aria-hidden /></button>
    </div>
  );
}

const SHORTCUTS_KEY = 'meritgate-shortcuts';
const SEQUENCE_MS = 1200;

function ShortcutHelp({ pages, enabled, onToggle, onClose }: { pages: NavItem[]; enabled: boolean; onToggle: (enabled: boolean) => void; onClose: () => void }) {
  const rows: [string[], string][] = [[['Ctrl', 'K'], 'Search'], [['/'], 'Search'], [['?'], 'Show this list'], ...pages.map((page): [string[], string] => [['G', page.hotkey.toUpperCase()], page.label])];
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose}>
      <label className="flex items-center gap-2 text-sm text-soft mb-4"><input type="checkbox" checked={enabled} onChange={(event) => onToggle(event.target.checked)} className="accent-emerald-700" />Use single-key shortcuts</label>
      <dl className="grid sm:grid-cols-2 gap-x-6 text-sm">
        {rows.map(([combo, label]) => (
          <div key={combo.join('')} className="flex items-center justify-between gap-3 py-1.5 border-b border-line-soft"><dt className="text-soft">{label}</dt><dd className="flex gap-1">{combo.map((key) => <kbd key={key} className="rounded border border-line bg-sunken px-1.5 py-0.5 font-mono text-xs text-ink">{key}</kbd>)}</dd></div>
        ))}
      </dl>
    </Modal>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const user = useUser();
  const { meta, theme, toggleTheme, signOut } = useSession();
  const path = usePath();
  const notify = useToast();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [helping, setHelping] = useState(false);
  const [shortcuts, setShortcuts] = useState(() => localStorage.getItem(SHORTCUTS_KEY) !== 'off');
  const groups = NAV[user.role];
  const account: NavItem = { to: '/app/account', label: 'My account', icon: UserCog, hotkey: 'a' };
  const pages = [...groups.flatMap((group) => group.items), account];
  const highlight = useSlidingHighlight<HTMLElement>(path);

  useEffect(() => setMenuOpen(false), [path]);
  useEffect(() => {
    let sequenceStart = -Infinity;
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'k') {
        event.preventDefault();
        setSearching(true);
        return;
      }
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]');
      if (!shortcuts || typing || event.ctrlKey || event.metaKey || event.altKey) return;
      const page = event.timeStamp - sequenceStart < SEQUENCE_MS ? pages.find((item) => item.hotkey === key) : undefined;
      sequenceStart = key === 'g' ? event.timeStamp : -Infinity;
      if (page) navigate(page.to);
      else if (key === '?') setHelping(true);
      else if (key === '/') {
        event.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // The page list depends only on the role.
  }, [shortcuts, user.role]);

  return (
    <div className="min-h-screen bg-canvas text-ink lg:flex">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-surface">Skip to content</a>
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} aria-hidden />}
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-64 bg-[#111113] text-zinc-100 border-r border-zinc-800 flex flex-col transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 lg:visible ${menuOpen ? 'translate-x-0' : '-translate-x-full invisible'}`}>
        <div className="flex items-start justify-between gap-2 p-5 pb-4">
          <Link to="/" className="font-display text-lg font-bold text-white">MeritGate ATS<span className="block font-sans text-xs font-medium text-zinc-400 mt-0.5">{meta.companyName}</span></Link>
          <button type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} className="lg:hidden p-1.5 text-zinc-400 hover:text-white"><X className="w-5 h-5" aria-hidden /></button>
        </div>
        <nav ref={highlight.ref} aria-label="Workspace" className="relative flex-1 overflow-y-auto px-4 space-y-5">
          {highlight.box && <span aria-hidden className="slide-highlight rounded-lg bg-emerald-700" style={highlight.box} />}
          {groups.map((group) => (
            <div key={group.heading} className="space-y-1">
              <p className="px-3 pb-1 text-xs font-semibold text-zinc-400">{group.heading}</p>
              {group.items.map((item) => <NavLink key={item.to} item={item} path={path} />)}
            </div>
          ))}
        </nav>
        <div className="p-4 border-t border-zinc-800 space-y-1">
          <div className="px-3 pb-2">
            <p className="text-sm font-semibold text-white truncate">{user.name}</p>
            <p className="text-xs text-zinc-400 truncate">{ROLE_LABELS[user.role]}</p>
          </div>
          <div className={path === account.to ? 'rounded-lg bg-emerald-700' : ''}><NavLink item={account} path={path} /></div>
          <button type="button" onClick={() => signOut().catch((err: unknown) => notify(messageOf(err), 'error'))} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white">
            <LogOut className="w-4 h-4" aria-hidden />Sign out
          </button>
        </div>
      </aside>
      <div className="flex-1 min-w-0">
        <header className="no-print sticky top-0 z-20 bg-surface border-b border-line h-14 px-4 sm:px-8 flex items-center gap-2">
          <IconButton label="Open menu" icon={Menu} aria-expanded={menuOpen} onClick={() => setMenuOpen(true)} className="lg:hidden" />
          <Button variant="secondary" size="sm" icon={Search} onClick={() => setSearching(true)} className="text-muted! font-medium!">Search <kbd className="hidden sm:inline ml-3 font-mono text-[11px]">Ctrl K</kbd></Button>
          <div className="ml-auto flex items-center gap-1">
            <IconButton label="Keyboard shortcuts" icon={Keyboard} onClick={() => setHelping(true)} className="hidden lg:block" />
            <IconButton label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} icon={theme === 'dark' ? Sun : Moon} onClick={toggleTheme} />
            <Notifications />
          </div>
        </header>
        <Announcement text={meta.announcement} />
        <main id="content" className="px-4 py-6 sm:px-8 sm:py-8 max-w-[1320px] mx-auto"><div key={path} className="animate-page">{children}</div></main>
      </div>
      {searching && <CommandPalette pages={pages} searchable={user.role === 'hr_admin'} onClose={() => setSearching(false)} />}
      {helping && <ShortcutHelp pages={pages} enabled={shortcuts} onToggle={(on) => { setShortcuts(on); localStorage.setItem(SHORTCUTS_KEY, on ? 'on' : 'off'); }} onClose={() => setHelping(false)} />}
    </div>
  );
}

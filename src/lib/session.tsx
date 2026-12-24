import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SessionUser } from '../types/ats.ts';
import { flushSync } from 'react-dom';
import { api, setSignedOutHandler } from './api.ts';
import { navigate } from './router.tsx';

export interface Meta {
  companyName: string;
  registrationOpen: boolean;
  needsSetup: boolean;
  setupCodeRequired: boolean;
  canLoadDemo: boolean;
  announcement: string;
}

type Theme = 'light' | 'dark';

interface SessionValue {
  user: SessionUser | null;
  meta: Meta;
  theme: Theme;
  toggleTheme: (event?: { clientX: number; clientY: number }) => void;
  setUser: (user: SessionUser | null) => void;
  signOut: () => Promise<void>;
  refreshMeta: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);
const THEME_KEY = 'meritgate-theme';

function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function SessionProvider({ children, fallback }: { children: ReactNode; fallback: (error: string | null) => ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const refreshMeta = useCallback(async () => setMeta(await api<Meta>('GET', '/public/meta')), []);

  useEffect(() => {
    Promise.all([api<{ user: SessionUser | null }>('GET', '/auth/me'), refreshMeta()])
      .then(([me]) => setUser(me.user))
      .catch((err: Error) => setFailure(err.message));
    setSignedOutHandler(() => {
      setUser((current) => {
        if (current) navigate('/login?ended=1');
        return null;
      });
    });
  }, [refreshMeta]);

  // Settings, demo data and the first HR account can change while a page sits open.
  const userId = user?.id;
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') refreshMeta().catch(() => {}); // The next request reports a lost connection.
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [userId, refreshMeta]);

  const toggleTheme = useCallback((event?: { clientX: number; clientY: number }) => {
    const root = document.documentElement;
    const next = root.classList.contains('dark') ? 'light' : 'dark';
    const apply = () => {
      root.classList.toggle('dark', next === 'dark');
      flushSync(() => setTheme(next));
    };
    localStorage.setItem(THEME_KEY, next);
    if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply();
      return;
    }
    root.style.setProperty('--from-x', `${event?.clientX ?? window.innerWidth}px`);
    root.style.setProperty('--from-y', `${event?.clientY ?? 0}px`);
    document.startViewTransition(apply);
  }, []);

  const signOut = useCallback(async () => {
    await api('POST', '/auth/logout');
    // Unsaved scoring drafts must not stay behind on a shared computer.
    sessionStorage.clear();
    setUser(null);
    navigate('/login');
  }, []);

  const value = useMemo(
    () => meta && { user, meta, theme, toggleTheme, setUser, signOut, refreshMeta },
    [user, meta, theme, toggleTheme, signOut, refreshMeta],
  );
  return value ? <SessionContext value={value}>{children}</SessionContext> : fallback(failure);
}

export function useSession(): SessionValue {
  const value = use(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

/** For screens that only render when signed in. */
export function useUser(): SessionUser {
  const { user } = useSession();
  if (!user) throw new Error('No signed-in user');
  return user;
}

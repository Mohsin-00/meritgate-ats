import { Moon, ShieldCheck, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '../lib/router.tsx';
import { useSession } from '../lib/session.tsx';

export function PublicLayout({ children }: { children: ReactNode }) {
  const { user, meta, theme, toggleTheme } = useSession();
  const ThemeIcon = theme === 'dark' ? Sun : Moon;
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3 focus:bg-surface">Skip to content</a>
      <header className="sticky top-0 z-30 bg-[#111113] text-white border-b border-zinc-800 no-print">
        <div className="max-w-[1240px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
          <Link to="/" className="font-display text-base sm:text-lg font-bold tracking-tight whitespace-nowrap">MeritGate ATS</Link>
          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-300">
            <Link to="/#workflow" className="hover:text-white">How it works</Link>
            <Link to="/careers" className="hover:text-white">Open roles</Link>
            <Link to="/resume-checker" className="hover:text-white">Resume checker</Link>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <button type="button" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`} className="p-2 rounded-lg text-zinc-300 hover:text-white hover:bg-zinc-800">
              <ThemeIcon className="w-4.5 h-4.5" aria-hidden />
            </button>
            <Link to={user ? '/app' : '/login'} className="px-3 sm:px-4 py-2 text-sm font-semibold bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap">
              {user ? 'Open workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
        <nav aria-label="Primary, small screens" className="md:hidden flex justify-center gap-6 pb-3 text-xs font-medium text-zinc-300">
          <Link to="/careers">Open roles</Link>
          <Link to="/resume-checker">Resume checker</Link>
        </nav>
      </header>
      <div id="content" className="flex-1">{children}</div>
      <footer className="border-t border-line bg-surface no-print">
        <div className="max-w-[1240px] mx-auto px-5 sm:px-8 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span className="flex items-center gap-2 font-medium text-ink"><ShieldCheck className="w-4 h-4 text-brand" aria-hidden />{meta.companyName} · Powered by MeritGate ATS</span>
          <span>Blind screening · Structured interviews · Human decisions</span>
        </div>
      </footer>
    </div>
  );
}

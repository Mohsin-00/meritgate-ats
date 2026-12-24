import { CheckCircle2, Loader2, X, XCircle, type LucideIcon } from 'lucide-react';
import {
  createContext, use, useCallback, useEffect, useId, useRef, useState,
  type ButtonHTMLAttributes, type ReactElement, type ReactNode, cloneElement,
} from 'react';
import { messageOf } from '../lib/api.ts';
import { STAGE_LABELS } from '../shared/workflow.ts';
import type { ApplicationStage } from '../types/ats.ts';
import { AnimatedNumber, useSlidingHighlight } from './motion.tsx';

const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(' ');

// ---- Buttons ----------------------------------------------------------------
const VARIANTS = {
  primary: 'bg-emerald-700 text-white hover:bg-emerald-800',
  secondary: 'bg-surface text-ink border border-line hover:border-mark',
  ghost: 'text-soft hover:bg-sunken hover:text-ink',
  danger: 'bg-rose-700 text-white hover:bg-rose-800',
} as const;

const buttonClass = (variant: keyof typeof VARIANTS, size: 'sm' | 'md', extra = ''): string =>
  cx(
    'inline-flex items-center justify-center gap-1.5 font-semibold rounded-xl whitespace-nowrap transition enabled:active:scale-[0.97] disabled:opacity-50 disabled:cursor-not-allowed',
    size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2.5 text-sm',
    VARIANTS[variant],
    extra,
  );

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS;
  size?: 'sm' | 'md';
  icon?: LucideIcon;
  busy?: boolean;
}

export function Button({ variant = 'primary', size = 'md', icon: Icon, busy, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" disabled={disabled || busy} aria-busy={busy} className={buttonClass(variant, size, className)} {...rest}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, icon: Icon, className, ...rest }: { label: string; icon: LucideIcon } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('p-2 rounded-lg text-muted hover:text-ink hover:bg-sunken transition-colors', className)} {...rest}>
      <Icon className="w-4.5 h-4.5" aria-hidden />
    </button>
  );
}

// ---- Forms --------------------------------------------------------------------
/** Labels one control and wires up its hint and error for screen readers. */
export function Field({ label, error, hint, className, children }: {
  label: string; error?: string; hint?: ReactNode; className?: string;
  children: ReactElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs font-semibold text-soft mb-1.5">{label}</label>
      {cloneElement(children, { id, 'aria-invalid': Boolean(error), 'aria-describedby': error || hint ? noteId : undefined })}
      {(error || hint) && (
        <p id={noteId} className={cx('text-xs mt-1.5', error ? 'text-danger' : 'text-muted')}>{error || hint}</p>
      )}
    </div>
  );
}

export function Alert({ tone = 'danger', children }: { tone?: 'danger' | 'info' | 'success' | 'warn'; children: ReactNode }) {
  const tones = {
    danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info',
    success: 'bg-brand-soft text-brand', warn: 'bg-warn-soft text-warn',
  };
  return <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('rounded-xl px-4 py-3 text-sm', tones[tone])}>{children}</div>;
}

// ---- Surfaces -------------------------------------------------------------------
export function Card({ title, description, actions, children, className }: {
  title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <section className={cx('bg-surface border border-line rounded-2xl p-5 sm:p-6', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-ink">{title}</h2>
            {description && <p className="text-xs text-muted mt-0.5">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {description && <p className="text-sm text-muted mt-1 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="card-interactive bg-surface border border-line rounded-2xl p-5">
      <p className="text-xs font-medium text-muted">{label}</p>
      <p className="font-display text-2xl font-bold text-ink mt-1 tabular-nums">{typeof value === 'number' ? <AnimatedNumber value={value} /> : value}</p>
      {note && <p className="text-xs text-muted mt-1">{note}</p>}
    </div>
  );
}

const TONES = {
  neutral: 'bg-sunken text-soft', brand: 'bg-brand-soft text-brand', warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info',
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap', TONES[tone])}>{children}</span>;
}

const STAGE_TONES: Record<ApplicationStage, Tone> = {
  blind_review: 'neutral', interview_panel: 'info', calibration: 'warn', offer: 'warn', hired: 'brand', rejected: 'danger', withdrawn: 'neutral',
};
export function StageBadge({ stage, labels = STAGE_LABELS }: { stage: ApplicationStage; labels?: Record<ApplicationStage, string> }) {
  return <Badge tone={STAGE_TONES[stage]}>{labels[stage]}</Badge>;
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="border border-dashed border-line rounded-2xl px-6 py-12 text-center">
      <Icon className="w-7 h-7 mx-auto text-muted" aria-hidden />
      <p className="font-semibold text-ink mt-3">{title}</p>
      {children && <div className="text-sm text-muted mt-1 space-y-4">{children}</div>}
    </div>
  );
}

/** Shows an error or a loading skeleton until data is available. */
export function Loading({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  if (error) {
    return (
      <Alert>
        {error}{' '}
        {onRetry && <button type="button" onClick={onRetry} className="font-semibold underline">Try again</button>}
      </Alert>
    );
  }
  return (
    <div className="space-y-4" role="status" aria-label="Loading">
      <div className="h-24 skeleton rounded-2xl" />
      <div className="h-64 skeleton rounded-2xl" />
    </div>
  );
}

export function Tabs<T extends string>({ items, active, onChange, label }: {
  items: { key: T; label: string; count?: number }[]; active: T; onChange: (key: T) => void; label: string;
}) {
  const { ref, box } = useSlidingHighlight<HTMLDivElement>(active);
  return (
    <div ref={ref} role="group" aria-label={label} className="relative flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-line no-print">
      {items.map((item) => (
        <button
          key={item.key} type="button" data-active={active === item.key} aria-pressed={active === item.key}
          onClick={(event) => { event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); onChange(item.key); }}
          className={cx(
            'px-3 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors',
            active === item.key ? 'text-ink' : 'text-muted hover:text-ink',
          )}
        >
          {item.label}{item.count ? <span className="ml-1.5 text-xs text-muted tabular-nums">{item.count}</span> : null}
        </button>
      ))}
      {box && <span aria-hidden className="slide-highlight bottom-0 h-0.5 bg-mark" style={{ left: box.left, width: box.width }} />}
    </div>
  );
}

// ---- Dialogs ----------------------------------------------------------------------
/** Native <dialog>: focus trapping, Escape and background inertness come from the browser. */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // The browser would focus the Close button; start in the first field instead.
    dialog?.querySelector<HTMLElement>('input, textarea, select')?.focus();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onMouseDown={(event) => { if (event.target === ref.current) onClose(); }}
      className={cx('w-[calc(100%-2rem)] rounded-2xl bg-surface text-ink border border-line shadow-2xl p-0', wide ? 'max-w-2xl' : 'max-w-lg')}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <h2 id={titleId} className="font-display text-lg font-bold">{title}</h2>
          <IconButton label="Close" icon={X} onClick={onClose} className="-mt-1 -mr-1" />
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap justify-end gap-2 pt-5">{children}</div>;
}

export function ConfirmModal({ title, body, confirmLabel, danger, onConfirm, onClose }: {
  title: string; body: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => Promise<unknown>; onClose: () => void;
}) {
  const { busy, error, run } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      <div className="text-sm text-soft space-y-3">{body}</div>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <ModalActions>
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={() => run(async () => { await onConfirm(); onClose(); })}>{confirmLabel}</Button>
      </ModalActions>
    </Modal>
  );
}

// ---- Toasts and actions --------------------------------------------------------------
type Notify = (message: string, tone?: 'success' | 'error') => void;
const ToastContext = createContext<Notify>(() => {});
export const useToast = (): Notify => use(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; tone: 'success' | 'error' }[]>([]);
  const nextId = useRef(0);
  const notify = useCallback<Notify>((message, tone = 'success') => {
    const id = nextId.current++;
    setToasts((current) => [...current.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 5000);
  }, []);
  return (
    <ToastContext value={notify}>
      {children}
      <div aria-live="polite" className="fixed bottom-4 right-4 z-50 space-y-2 w-[min(22rem,calc(100vw-2rem))] no-print">
        {toasts.map((toast) => (
          <div key={toast.id} className="flex items-start gap-2.5 bg-zinc-900 text-white border border-zinc-700 rounded-xl px-4 py-3 text-sm shadow-xl animate-toast">
            {toast.tone === 'success'
              ? <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400" aria-hidden />
              : <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden />}
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </ToastContext>
  );
}

/** Runs a request with busy and error state, so buttons cannot be double-submitted. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const run = useCallback(async (work: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await work();
    } catch (err) {
      setError(messageOf(err));
      if (err && typeof err === 'object' && 'fields' in err) setFields(err.fields as Record<string, string>);
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, fields, run, setError };
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const notify = useToast();
  return (
    <div className="flex gap-2">
      <input readOnly value={value} aria-label={label} onFocus={(event) => event.target.select()} className="field font-mono text-xs" />
      <Button
        variant="secondary"
        onClick={() => navigator.clipboard.writeText(value).then(() => notify('Copied.'), () => notify('Copy failed. Select the text instead.', 'error'))}
      >
        Copy
      </Button>
    </div>
  );
}

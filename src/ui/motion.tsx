import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

export const prefersStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Position of the child marked data-active="true", for a highlight that slides between items. */
export function useSlidingHighlight<T extends HTMLElement>(active: string) {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const container = ref.current;
    const target = container?.querySelector<HTMLElement>('[data-active="true"]');
    if (!container || !target) {
      setBox(null);
      return;
    }
    const measure = () => setBox({ left: target.offsetLeft, top: target.offsetTop, width: target.offsetWidth, height: target.offsetHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(target); // Web fonts can change its width after the first paint.
    return () => observer.disconnect();
  }, [active]);
  return { ref, box };
}

const GLYPHS = 'ABCDEFGHKLMNPRSTUVXYZ0123456789#%&*';

/** Resolves into its text letter by letter. Decorative: hide it from screen readers. */
export function ScrambleText({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (prefersStill()) {
      setShown(text);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const settled = Math.floor(Math.min(1, (now - start) / 650) * text.length);
      const noise = [...text.slice(settled)].map((char) => (char === ' ' ? ' ' : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]));
      setShown(text.slice(0, settled) + noise.join(''));
      if (settled < text.length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [text]);
  return <span className={className}>{shown}</span>;
}

const CONFETTI = Array.from({ length: 70 }, (_, i) => ({
  left: `${Math.random() * 100}%`,
  background: ['#10b981', '#34d399', '#fbbf24', '#7dd3fc', '#fb7185'][i % 5],
  '--drift': `${Math.random() * 24 - 12}vw`, '--spin': `${Math.random() * 1080 - 540}deg`,
  '--time': `${2 + Math.random() * 1.4}s`, '--wait': `${Math.random() * 0.5}s`,
}) as React.CSSProperties);

/** One burst, for a hire. */
export function Confetti({ onDone }: { onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = setTimeout(() => done.current(), prefersStill() ? 0 : 4000);
    return () => clearTimeout(timer);
  }, []);
  if (prefersStill()) return null;
  return <div aria-hidden className="fixed inset-0 z-50 overflow-hidden pointer-events-none no-print">{CONFETTI.map((style, i) => <span key={i} className="confetti" style={style} />)}</div>;
}

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  decimals = 0,
  suffix = '',
  prefix = '',
  durationMs = 680,
  className = '',
}) => {
  const [displayVal, setDisplayVal] = useState<number>(value);
  const prevRef = useRef<number>(0);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplayVal(value);
      prevRef.current = value;
      return;
    }

    const startVal = prevRef.current;
    const delta = value - startVal;
    if (Math.abs(delta) < 0.001) {
      setDisplayVal(value);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayVal(startVal + delta * eased);

      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayVal(value);
        prevRef.current = value;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frameId);
      prevRef.current = value;
    };
  }, [value, durationMs]);

  const formatted =
    decimals > 0 ? displayVal.toFixed(decimals) : Math.round(displayVal).toString();

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
};

interface RevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

export const RevealSection: React.FC<RevealSectionProps> = ({
  children,
  className = '',
  delayMs = 0,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.top <= window.innerHeight * 1.1) {
      setVisible(true);
      return;
    }

    setVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.01, rootMargin: '160px 0px 160px 0px' },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{
        transitionDelay: `${delayMs}ms`,
        transition:
          'opacity 360ms cubic-bezier(0.16, 1, 0.3, 1), transform 360ms cubic-bezier(0.16, 1, 0.3, 1)',
      }}
      className={`${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
      } ${className}`}
    >
      {children}
    </div>
  );
};

export interface SlidingTabItem<T extends string> {
  key: T;
  label: string;
}

interface SlidingTabsProps<T extends string> {
  items: readonly SlidingTabItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  ariaLabel: string;
  variant?: 'default' | 'compact';
}

export function SlidingTabs<T extends string>({
  items,
  activeKey,
  onChange,
  ariaLabel,
  variant = 'default',
}: SlidingTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillStyle, setPillStyle] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
  });

  const measureActiveTab = () => {
    const activeBtn = buttonRefs.current[activeKey];
    const container = containerRef.current;
    if (!activeBtn || !container) return;
    setPillStyle({
      left: activeBtn.offsetLeft,
      top: activeBtn.offsetTop,
      width: activeBtn.offsetWidth,
      height: activeBtn.offsetHeight,
    });
  };

  useLayoutEffect(() => {
    measureActiveTab();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, items.length]);

  useEffect(() => {
    const onResize = () => measureActiveTab();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  const isCompact = variant === 'compact';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative inline-flex flex-wrap items-center gap-1 rounded-xl ${
        isCompact ? 'p-1 bg-sunken' : 'p-1.5 bg-sunken'
      }`}
    >
      {pillStyle.width > 0 && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 rounded-lg bg-[#111113] shadow-sm pointer-events-none"
          style={{
            width: pillStyle.width,
            height: pillStyle.height,
            transform: `translate3d(${pillStyle.left}px, ${pillStyle.top}px, 0)`,
            transition:
              'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), width 260ms cubic-bezier(0.16, 1, 0.3, 1), height 260ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        />
      )}

      {items.map((item) => {
        const isActive = item.key === activeKey;
        return (
          <button
            key={item.key}
            ref={(el) => {
              buttonRefs.current[item.key] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.key)}
            className={`relative z-10 font-semibold rounded-lg transition-colors duration-200 whitespace-nowrap ${
              isCompact ? 'px-3.5 py-1.5 text-xs' : 'px-4 py-2 text-xs'
            } ${
              isActive
                ? 'text-white'
                : 'text-soft hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

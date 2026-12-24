import type { CSSProperties } from 'react';
import type { BarsQuestion, InterviewScorecard } from '../types/ats.ts';

export function RadialGauge({ value, max = 100, size = 56, text, label, onDark }: {
  value: number; max?: number; size?: number; text: string; label: string; onDark?: boolean;
}) {
  const stroke = Math.max(4, size / 11);
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const share = Math.min(1, Math.max(0, value / max));
  return (
    <div role="img" aria-label={`${label}: ${text}`} title={label} className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} stroke={onDark ? '#27272a' : 'var(--sunken)'} />
        <circle
          cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} strokeLinecap="round" className="animate-gauge"
          stroke={onDark ? '#34d399' : 'var(--mark)'} strokeDasharray={length} strokeDashoffset={length * (1 - share)}
          style={{ '--length': length, transition: 'stroke-dashoffset 600ms ease-out' } as CSSProperties}
        />
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-mono font-bold tabular-nums ${onDark ? 'text-white' : 'text-ink'}`} style={{ fontSize: size / 4.4 }}>
        {text}
      </span>
    </div>
  );
}

/** Horizontal bars on one shared scale; every value is printed, so no legend or axis is needed. */
export function BarList({ items, max, onSelect }: {
  items: { key: string; label: string; value: number | null; display?: string; detail?: string }[];
  max?: number; onSelect?: (key: string) => void;
}) {
  const scale = max ?? Math.max(1, ...items.map((item) => item.value ?? 0));
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-xs">
              <span className="font-medium text-ink truncate">{item.label}</span>
              <span className="shrink-0 text-muted tabular-nums">
                {item.detail && <span className="mr-2">{item.detail}</span>}
                <span className="font-semibold text-ink">{item.display ?? item.value ?? '—'}</span>
              </span>
            </span>
            <span className="block h-2 mt-1.5 rounded-r bg-sunken overflow-hidden">
              <span className="animate-bar-grow block h-full rounded-r bg-mark" style={{ width: `${((item.value ?? 0) / scale) * 100}%` }} />
            </span>
          </>
        );
        return (
          <li key={item.key}>
            {onSelect
              ? <button type="button" onClick={() => onSelect(item.key)} className="block w-full text-left rounded-lg hover:opacity-80">{body}</button>
              : <div>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function ColumnChart({ items, label }: { items: { key: string; label: string; value: number }[]; label: string }) {
  const scale = Math.max(1, ...items.map((item) => item.value));
  return (
    <figure aria-label={label}>
      <div className="flex items-end gap-2 h-36 border-b border-line">
        {items.map((item) => (
          <div key={item.key} title={`${item.label}: ${item.value}`} className="group flex-1 flex flex-col justify-end items-center h-full">
            <span className="text-xs font-semibold text-ink tabular-nums mb-1">{item.value || ''}</span>
            <div className="animate-column w-full max-w-9 rounded-t bg-mark group-hover:opacity-80" style={{ height: `${(item.value / scale) * 80}%` }} />
          </div>
        ))}
      </div>
      <div className="flex gap-2 mt-2">
        {items.map((item) => <span key={item.key} className="flex-1 text-center text-[11px] leading-tight text-muted">{item.label}</span>)}
      </div>
    </figure>
  );
}

/** Panel scores by question. Spread of 2 or more points marks where the panel disagreed. */
export function ScoreMatrix({ questions, scorecards }: { questions: BarsQuestion[]; scorecards: InterviewScorecard[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted border-b border-line">
            <th className="py-2 pr-4 font-semibold">Question</th>
            {scorecards.map((card) => <th key={card.id} className="py-2 px-3 font-semibold text-center">{card.panelistName}</th>)}
            <th className="py-2 pl-3 font-semibold text-center">Spread</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {questions.map((question, index) => {
            const scores = scorecards.map((card) => card.ratings.find((rating) => rating.questionId === question.id)?.score ?? null);
            const known = scores.filter((score) => score !== null);
            const spread = known.length > 1 ? Math.max(...known) - Math.min(...known) : null;
            return (
              <tr key={question.id}>
                <td className="py-2.5 pr-4"><span className="font-medium text-ink">Q{index + 1}</span> <span className="text-muted">{question.category}</span></td>
                {scores.map((score, i) => (
                  <td key={scorecards[i].id} className="py-2.5 px-3 text-center">
                    <span className="inline-flex w-9 justify-center rounded-md py-1 font-mono font-semibold text-ink" style={{ background: score ? `color-mix(in srgb, var(--mark) ${score * 9}%, transparent)` : undefined }}>
                      {score ?? '—'}
                    </span>
                  </td>
                ))}
                <td className={`py-2.5 pl-3 text-center font-mono ${spread !== null && spread >= 2 ? 'text-danger font-bold' : 'text-muted'}`}>
                  {spread ?? '—'}{spread !== null && spread >= 2 ? ' ⚠' : ''}
                </td>
              </tr>
            );
          })}
          <tr>
            <td className="py-2.5 pr-4 font-semibold text-ink">Average</td>
            {scorecards.map((card) => <td key={card.id} className="py-2.5 px-3 text-center font-mono font-bold text-ink">{card.averageScore.toFixed(2)}</td>)}
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

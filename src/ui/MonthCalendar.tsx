import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { plural, toLocalInput } from '../lib/format.ts';
import type { Interview } from '../types/ats.ts';
import { Button, Card, IconButton } from './kit.tsx';

const dayKey = (date: Date): string => toLocalInput(date).slice(0, 10);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PER_DAY = 2;

/** One month of interviews. Selecting a day lists its interviews underneath. */
export function MonthCalendar({ interviews, nameOf, renderItem }: {
  interviews: Interview[]; nameOf: (item: Interview) => string; renderItem: (item: Interview) => ReactNode;
}) {
  const today = dayKey(new Date());
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const byDay = new Map<string, Interview[]>();
  for (const item of interviews) {
    const key = dayKey(new Date(item.startsAt));
    byDay.set(key, [...(byDay.get(key) ?? []), item]);
  }
  const lead = (month.getDay() + 6) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const days = Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - lead + 1));
  const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const chosen = byDay.get(selected) ?? [];
  const longDate = (key: string) => new Date(`${key}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return (
    <div className="space-y-5">
      <Card>
        <div className="flex items-center gap-1 mb-4">
          <h2 aria-live="polite" className="font-display text-base font-bold text-ink mr-auto">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
          <Button size="sm" variant="ghost" onClick={() => { setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); setSelected(today); }}>Today</Button>
          <IconButton label="Previous month" icon={ChevronLeft} onClick={() => move(-1)} />
          <IconButton label="Next month" icon={ChevronRight} onClick={() => move(1)} />
        </div>
        <div className="grid grid-cols-7 text-xs text-muted font-semibold pb-2">{WEEKDAYS.map((day) => <span key={day} className="px-1.5">{day}</span>)}</div>
        <div key={month.toISOString()} className="animate-page grid grid-cols-7 gap-1">
          {days.map((date) => {
            const key = dayKey(date);
            const items = byDay.get(key) ?? [];
            return (
              <button
                key={key} type="button" aria-pressed={key === selected} aria-label={`${longDate(key)}, ${plural(items.length, 'interview')}`} onClick={() => setSelected(key)}
                className={`min-h-12 sm:min-h-22 min-w-0 rounded-lg border p-1.5 text-left align-top flex flex-col gap-1 transition-colors ${key === selected ? 'border-mark bg-brand-soft' : 'border-line-soft hover:bg-hover'} ${date.getMonth() === month.getMonth() ? '' : 'opacity-45'}`}
              >
                <span className={`text-xs tabular-nums ${key === today ? 'font-bold text-brand' : 'text-soft'}`}>{date.getDate()}</span>
                {items.length > 0 && <span className="sm:hidden w-1.5 h-1.5 rounded-full bg-mark" />}
                {items.slice(0, PER_DAY).map((item) => <span key={item.id} className={`hidden sm:block rounded bg-sunken px-1.5 py-1 text-[11px] leading-tight text-ink ${item.status === 'cancelled' ? 'line-through opacity-60' : ''}`}><span className="block text-muted">{new Date(item.startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span><span className="block truncate">{nameOf(item)}</span></span>)}
                {items.length > PER_DAY && <span className="hidden sm:block text-[11px] text-muted px-1.5">+{items.length - PER_DAY} more</span>}
              </button>
            );
          })}
        </div>
      </Card>
      <Card title={longDate(selected)}>{chosen.length === 0 ? <p className="text-sm text-muted">No interviews on this day.</p> : <div className="divide-y divide-line-soft -my-4">{chosen.map(renderItem)}</div>}</Card>
    </div>
  );
}

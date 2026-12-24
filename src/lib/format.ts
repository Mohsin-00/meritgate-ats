export const formatDate = (iso: string): string =>
  new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const formatDateTime = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function timeAgo(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h ago`;
  const days = Math.round(minutes / 1440);
  return days < 30 ? `${days} day${days === 1 ? '' : 's'} ago` : formatDate(iso);
}

export const daysSince = (iso: string): number => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000));

/** A Date in the format <input type="datetime-local"> expects, in local time. */
export function toLocalInput(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const isoDay = (daysFromNow: number): string => toLocalInput(new Date(Date.now() + daysFromNow * 86_400_000)).slice(0, 10);

export const splitList = (text: string, separator: RegExp | string): string[] =>
  text.split(separator).map((item) => item.trim()).filter(Boolean);

export const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

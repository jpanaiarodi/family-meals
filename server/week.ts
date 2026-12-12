// Calendar weeks run Sunday → Saturday. Dates are plain YYYY-MM-DD strings.
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function weekDates(input: string | null | undefined): string[] {
  const d = input && /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T00:00:00Z`) : new Date();
  const s = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - d.getUTCDay()));
  return Array.from({ length: 7 }, (_, i) => iso(new Date(s.getTime() + i * 86_400_000)));
}

export const daysIn = (days: string) => (days === 'weekdays' ? 5 : days === 'weekends' ? 2 : 7);

// The week the app opens on, from the phone's own clock. On Saturday it jumps
// ahead to next week, the one Sunday prep is for.
export function openingWeek(): string {
  const d = new Date();
  if (d.getDay() === 6) d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const day = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const shiftWeek = (iso: string, days: number) => {
  const d = day(iso); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
};
export const fmtDate = (iso: string, o: Intl.DateTimeFormatOptions) =>
  day(iso).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });

/** Today's date on this device, as YYYY-MM-DD. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

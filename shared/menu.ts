// Reads a pasted school lunch menu into dates and dishes. Handles lines like
//   12/14 Cheeseburger          Mon 12/14: Chicken nuggets      12/14/2026 - Pizza
//   Dec 14 – Quesadilla         Monday, December 14: Philly cheesesteak
// Lines it can't read are skipped (and shown back so you can fix them).

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAY = /^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s*/i;

export interface MenuEntry { date: string; item: string }

/** The year for a month/day: the one closest to the reference date (menus straddle New Year). */
function pickYear(month: number, day: number, ref: Date): number {
  const y = ref.getFullYear();
  const best = [y - 1, y, y + 1]
    .map((yy) => ({ yy, d: Math.abs(Date.UTC(yy, month - 1, day) - Date.UTC(y, ref.getMonth(), ref.getDate())) }))
    .sort((a, b) => a.d - b.d)[0];
  return best.yy;
}
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const valid = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const clean = (s: string) => s.replace(/^[\s\-–—:|.,]+/, '').replace(/\s+/g, ' ').trim();

export function parseMenu(text: string, ref = new Date()): { entries: MenuEntry[]; skipped: string[] } {
  const entries: MenuEntry[] = [];
  const skipped: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const rest = line.replace(WEEKDAY, '');
    let m = rest.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b(.*)$/);
    let month = 0, day = 0, year = 0, item = '';
    if (m) {
      month = +m[1]; day = +m[2]; item = m[4];
      year = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : pickYear(month, day, ref);
    } else if ((m = rest.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?(?:\s+(\d{4}))?\b(.*)$/))) {
      month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; day = +m[2]; item = m[4];
      year = m[3] ? +m[3] : month ? pickYear(month, day, ref) : 0;
    }
    item = clean(item);
    if (month && day && year && valid(year, month, day) && item) entries.push({ date: iso(year, month, day), item: item.slice(0, 80) });
    else skipped.push(line);
  }
  const seen = new Map(entries.map((e) => [e.date, e]));
  return { entries: [...seen.values()].sort((a, b) => a.date.localeCompare(b.date)), skipped };
}

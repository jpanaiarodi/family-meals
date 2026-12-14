// How much extra a cook-twice night makes for leftover lunches.
// Anyone whose usual lunch is "Dinner leftovers" eats from the most recent cook-twice
// dinner on each weekday until the next cook-twice night (that day included).
import type { Env } from './env';
import { weekDates } from './week';

/** Map of cook-twice date → extra batches to make for lunches (e.g. 0.97 ≈ one more batch). */
export async function lunchFactors(env: Env, hid: number, anyDateInWeek: string): Promise<Map<string, { factor: number; lunches: number; who: string[] }>> {
  const dates = weekDates(anyDateInWeek);
  const db = env.DB;
  const [twice, eaters, plates, members, picked] = await db.batch([
    db.prepare(`SELECT id, date FROM plan_days WHERE household_id = ? AND cook_twice = 1 AND date BETWEEN ? AND ? ORDER BY date`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT pm.member_id, m.name FROM personal_meals pm JOIN members m ON m.id = pm.member_id
                WHERE m.household_id = ? AND pm.archived = 0 AND pm.slot = 'lunch' AND pm.usual = 1 AND pm.name LIKE '%leftover%'`).bind(hid),
    db.prepare(`SELECT pl.plan_day_id, pl.member_id, pl.portion FROM plates pl JOIN plan_days p ON p.id = pl.plan_day_id
                WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare('SELECT id, kind, name FROM members WHERE household_id = ?').bind(hid),
    db.prepare(`SELECT d.member_id, p.id AS src_id, p.date AS src_date FROM day_log d JOIN plan_days p ON p.id = d.leftover_of
                 JOIN members m ON m.id = d.member_id WHERE m.household_id = ? AND d.action IN ('swap','extra') AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
  ]);
  const cooks = twice.results as { id: number; date: string }[];
  const lunchers = eaters.results as { member_id: number; name: string }[];
  const out = new Map<string, { factor: number; lunches: number; who: string[] }>();
  const ms = members.results as { id: number; kind: string; name: string }[];
  const ps = plates.results as { plan_day_id: number; member_id: number; portion: number }[];

  cooks.forEach((c, i) => {
    const start = dates.indexOf(c.date) + 1;
    const end = i + 1 < cooks.length ? dates.indexOf(cooks[i + 1].date) : 6;
    const weekdays = dates.slice(start, end + 1).filter((_, k) => { const d = start + k; return d >= 1 && d <= 5; }).length;
    if (!weekdays) return;
    const portion = (id: number, kind: string) => ps.find((p) => p.plan_day_id === c.id && p.member_id === id)?.portion ?? (kind === 'child' ? 0.6 : 1);
    const total = ms.reduce((s, m) => s + portion(m.id, m.kind), 0) || 1;
    const factor = lunchers.reduce((s, l) => s + weekdays * (portion(l.member_id, 'adult') / total), 0);
    if (lunchers.length) out.set(c.date, { factor: Math.round(factor * 100) / 100, lunches: weekdays * lunchers.length, who: lunchers.map((l) => l.name) });
  });

  // Meals picked as leftovers of a dinner ("last night's tacos for lunch"): one more portion each
  for (const p of picked.results as { member_id: number; src_id: number; src_date: string }[]) {
    const m = ms.find((x) => x.id === p.member_id);
    if (!m) continue;
    const portion = (id: number, kind: string) => ps.find((x) => x.plan_day_id === p.src_id && x.member_id === id)?.portion ?? (kind === 'child' ? 0.6 : 1);
    const total = ms.reduce((s, x) => s + portion(x.id, x.kind), 0) || 1;
    const cur = out.get(p.src_date) ?? { factor: 0, lunches: 0, who: [] };
    out.set(p.src_date, {
      factor: Math.round((cur.factor + portion(m.id, m.kind) / total) * 100) / 100,
      lunches: cur.lunches + 1, who: cur.who.includes(m.name) ? cur.who : [...cur.who, m.name],
    });
  }
  return out;
}

import { json, type Data, type Env } from '../env';
import type { PlanDay, PlanPlate, WeekPlan } from '../../shared/types';

const iso = (d: Date) => d.toISOString().slice(0, 10);

// The Sunday on or before a date (dates are calendar days, handled in UTC)
function sundayOf(input: string | null): Date {
  const d = input && /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T00:00:00Z`) : new Date();
  const s = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  s.setUTCDate(s.getUTCDate() - s.getUTCDay());
  return s;
}

type Row = {
  id: number; date: string; kind: PlanDay['kind']; cook_twice: number;
  title: string | null; core_meal: string | null; minutes: number | null; leftover_of_date: string | null;
};

// GET /api/plan?week=YYYY-MM-DD → the 7 days of that week
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const start = sundayOf(new URL(request.url).searchParams.get('week'));
  const dates = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start); d.setUTCDate(d.getUTCDate() + i); return iso(d);
  });

  const [days, plates] = await env.DB.batch([
    env.DB.prepare(
      `SELECT p.id, p.date, p.kind, p.cook_twice, r.title, c.name AS core_meal, c.minutes, src.date AS leftover_of_date
         FROM plan_days p
         LEFT JOIN remixes r ON r.id = p.remix_id
         LEFT JOIN core_meals c ON c.id = r.core_meal_id
         LEFT JOIN plan_days src ON src.id = p.leftover_of
        WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`,
    ).bind(data.user.household_id, dates[0], dates[6]),
    env.DB.prepare(
      `SELECT pl.plan_day_id, pl.member_id, pl.note, pl.portion
         FROM plates pl JOIN plan_days p ON p.id = pl.plan_day_id
        WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`,
    ).bind(data.user.household_id, dates[0], dates[6]),
  ]);

  const rows = days.results as Row[];
  const plateRows = plates.results as (PlanPlate & { plan_day_id: number })[];

  const week: WeekPlan = {
    week_of: dates[0],
    days: dates.map((date) => {
      const r = rows.find((x) => x.date === date);
      if (!r) return { date, kind: 'empty', title: null, core_meal: null, minutes: null, cook_twice: false, leftover_of_date: null, plates: [] };
      return {
        date, kind: r.kind, title: r.title, core_meal: r.core_meal, minutes: r.minutes,
        cook_twice: !!r.cook_twice, leftover_of_date: r.leftover_of_date,
        plates: plateRows.filter((p) => p.plan_day_id === r.id).map(({ member_id, note, portion }) => ({ member_id, note, portion })),
      };
    }),
  };
  return json(week);
};

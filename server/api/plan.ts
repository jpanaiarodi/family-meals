import { json, type Data, type Env } from '../env';
import { isOffKind, type PlanDay, type PlanPlate, type WeekPlan } from '../../shared/types';
import { weekDates } from '../week';

type Row = {
  id: number; date: string; kind: PlanDay['kind']; cook_twice: number;
  title: string | null; core_meal: string | null; minutes: number | null; leftover_of_date: string | null; off_kind: string | null;
};

// GET /api/plan?week=YYYY-MM-DD → the 7 days of that week
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const dates = weekDates(new URL(request.url).searchParams.get('week'));

  const [days, plates] = await env.DB.batch([
    env.DB.prepare(
      `SELECT p.id, p.date, p.kind, p.cook_twice, p.off_kind, r.title, c.name AS core_meal, c.minutes, src.date AS leftover_of_date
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
      if (!r) return { date, kind: 'empty', title: null, core_meal: null, minutes: null, cook_twice: false, leftover_of_date: null, off: null, plates: [], id: null };
      return {
        date, kind: r.kind, title: r.title, core_meal: r.core_meal, minutes: r.minutes,
        id: r.id,
        cook_twice: !!r.cook_twice, leftover_of_date: r.leftover_of_date,
        off: r.kind === 'free' || r.kind === 'out' ? (isOffKind(r.off_kind) ? r.off_kind : 'fend') : null,
        plates: plateRows.filter((p) => p.plan_day_id === r.id).map(({ member_id, note, portion }) => ({ member_id, note, portion })),
      };
    }),
  };
  return json(week);
};

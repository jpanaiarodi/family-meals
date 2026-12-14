import { json, type Data, type Env } from '../env';
import { today } from '../today';
import { weekDates } from '../week';
import type { WeekMeals } from '../../shared/types';

// GET /api/week?week=YYYY-MM-DD → every day of that week, everyone's meals (same as Today, 7 times)
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const dates = weekDates(new URL(request.url).searchParams.get('week'));
  const days = await Promise.all(dates.map((d) => today(env, data.user.household_id, d)));
  const out: WeekMeals = { week_of: dates[0], days };
  return json(out);
};

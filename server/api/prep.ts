import { json, type Data, type Env } from '../env';
import { weekDates } from '../week';

// GET /api/prep?week= → the Sunday prep list
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const week_of = weekDates(new URL(request.url).searchParams.get('week'))[0];
  const { results } = await env.DB.prepare(
    'SELECT id, task, for_day, done FROM prep_tasks WHERE household_id = ? AND week_of = ? ORDER BY for_day IS NOT NULL, for_day, id',
  ).bind(data.user.household_id, week_of).all<{ id: number; task: string; for_day: string | null; done: number }>();
  return json({ week_of, tasks: results.map((t) => ({ ...t, done: !!t.done })) });
};

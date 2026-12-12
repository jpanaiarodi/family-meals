import { json, type Data, type Env } from '../../env';
import { weekDates } from '../../week';

// PUT /api/personal/picks { personal_meal_id, week, picked } → add or remove an idea for that week
export const onRequestPut: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  let body: { personal_meal_id?: unknown; week?: unknown; picked?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const id = Number(body.personal_meal_id);
  if (!Number.isInteger(id)) return json({ error: 'personal_meal_id required' }, 400);
  const week_of = weekDates(typeof body.week === 'string' ? body.week : null)[0];

  const meal = await env.DB.prepare(
    `SELECT pm.member_id, pm.usual FROM personal_meals pm JOIN members m ON m.id = pm.member_id
      WHERE pm.id = ? AND m.household_id = ?`,
  ).bind(id, data.user.household_id).first<{ member_id: number; usual: number }>();
  if (!meal) return json({ error: 'Not found' }, 404);
  if (meal.usual) return json({ error: 'Usual meals are always on' }, 400);

  await env.DB.prepare(
    body.picked
      ? 'INSERT OR IGNORE INTO personal_picks (member_id, week_of, personal_meal_id) VALUES (?, ?, ?)'
      : 'DELETE FROM personal_picks WHERE member_id = ? AND week_of = ? AND personal_meal_id = ?',
  ).bind(meal.member_id, week_of, id).run();
  return json({ ok: true });
};

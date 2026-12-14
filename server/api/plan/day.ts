import { json, type Data, type Env } from '../../env';
import { planWeek } from '../../plan-builder';

// POST /api/plan/day { date, core_meal_id } → cook that dinner that day
//                    { date, free: true }   → make it a free night (out / fend for yourselves)
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { date?: unknown; core_meal_id?: unknown; free?: unknown };
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return json({ error: 'date required' }, 400);
  const hid = data.user.household_id;
  let choice: { pick?: number; free?: boolean };
  if (body.free === true) choice = { free: true };
  else {
    const id = Number(body.core_meal_id);
    const ok = Number.isInteger(id) && await env.DB.prepare('SELECT 1 FROM core_meals WHERE id = ? AND household_id = ? AND active = 1').bind(id, hid).first();
    if (!ok) return json({ error: 'Pick one of your dinners' }, 400);
    choice = { pick: id };
  }
  try {
    await planWeek(env, hid, body.date, body.date, choice);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Could not change that day' }, 400);
  }
  return json({ ok: true });
};

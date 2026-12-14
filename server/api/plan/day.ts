import { json, type Data, type Env } from '../../env';
import { planWeek, type DayChoice } from '../../plan-builder';
import { isOffKind } from '../../../shared/types';

// POST /api/plan/day { date, core_meal_id } → cook that dinner that day
//                    { date, leftovers: true } → leftovers from the latest dinner earlier that week
//                    { date, big_batch: true | false } → cook double (or not); off frees its leftover nights
//                    { date, off: 'out' | 'order' | 'fridge' | 'fend' } → not cooking
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { date?: unknown; core_meal_id?: unknown; off?: unknown; leftovers?: unknown; big_batch?: unknown };
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return json({ error: 'date required' }, 400);
  const hid = data.user.household_id;
  let choice: DayChoice;
  if (typeof body.big_batch === 'boolean') choice = { batch: body.big_batch };
  else if (body.leftovers === true) choice = { leftovers: true };
  else if (body.off !== undefined) {
    if (!isOffKind(body.off)) return json({ error: 'Unknown kind of night' }, 400);
    choice = { off: body.off };
  } else {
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

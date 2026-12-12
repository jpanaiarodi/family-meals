import { json, type Data, type Env } from '../../env';
import { planWeek } from '../../plan-builder';

// POST /api/plan/swap { date } → pick a different dinner for one cook night
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { date?: unknown };
  if (typeof body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) return json({ error: 'date required' }, 400);
  try {
    await planWeek(env, data.user.household_id, body.date, body.date);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Could not swap' }, 400);
  }
  return json({ ok: true });
};

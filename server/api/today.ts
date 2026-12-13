import { json, type Data, type Env } from '../env';
import { today } from '../today';

// GET /api/today?date=YYYY-MM-DD
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const date = new URL(request.url).searchParams.get('date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'date required' }, 400);
  return json(await today(env, data.user.household_id, date));
};

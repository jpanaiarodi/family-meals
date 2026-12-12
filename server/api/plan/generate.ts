import { json, type Data, type Env } from '../../env';
import { planWeek } from '../../plan-builder';

// POST /api/plan/generate { week } → plan the whole week from the house rules
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { week?: unknown };
  await planWeek(env, data.user.household_id, typeof body.week === 'string' ? body.week : null);
  return json({ ok: true });
};

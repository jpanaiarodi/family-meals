import { json, type Data, type Env } from '../../env';
import { buildList } from '../../shopping';

// POST /api/shopping/generate { week } → rebuild from the plan, keep check marks and extras
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { week?: unknown };
  return json(await buildList(env, data.user.household_id, typeof body.week === 'string' ? body.week : null));
};

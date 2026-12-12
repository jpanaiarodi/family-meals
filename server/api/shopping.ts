import { json, type Data, type Env } from '../env';
import { readList } from '../shopping';

// GET /api/shopping?week=
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) =>
  json(await readList(env, data.user.household_id, new URL(request.url).searchParams.get('week')));

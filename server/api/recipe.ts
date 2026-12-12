import { json, type Data, type Env } from '../env';
import { buildRecipe, RecipeError } from '../recipe';

// GET /api/recipe?date=YYYY-MM-DD → the recipe for that night's dinner
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const date = new URL(request.url).searchParams.get('date') ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'date required' }, 400);
  try { return json(await buildRecipe(env, data.user.household_id, date)); }
  catch (e) { if (e instanceof RecipeError) return json({ error: e.message }, 404); throw e; }
};

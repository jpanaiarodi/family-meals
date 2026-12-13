import { json, type Data, type Env } from '../../env';
import { weekDates } from '../../week';

// POST /api/shopping/items { name, week } → add a one-off item ("paper towels")
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const body = (await request.json().catch(() => ({}))) as { name?: unknown; week?: unknown };
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
  if (!name) return json({ error: 'Name required' }, 400);
  const week_of = weekDates(typeof body.week === 'string' ? body.week : null)[0];
  const row = await env.DB.prepare(
    `INSERT INTO shopping_items (household_id, free_text, week_of, source, people, recipes, store_id)
     VALUES (?, ?, ?, 'extra', '[]', '["Added by hand"]',
             (SELECT id FROM stores WHERE household_id = ? AND name = 'Giant' ORDER BY id LIMIT 1)) RETURNING id`,
  ).bind(data.user.household_id, name, week_of, data.user.household_id).first<{ id: number }>();
  return json({ id: row?.id }, 201);
};

import { json, type Data, type Env } from '../../env';

// PUT /api/pantry/:ingredientId { status: 'have' | 'low' | 'out' | null, use_soon?: boolean }
// null stops tracking the item. "Use soon" only makes sense for something you have.
export const onRequestPut: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const b = (await request.json().catch(() => ({}))) as { status?: unknown; use_soon?: unknown };
  if (!(b.status === null || b.status === 'have' || b.status === 'low' || b.status === 'out')) return json({ error: 'status must be have, low, out or null' }, 400);
  const exists = await env.DB.prepare('SELECT id FROM ingredients WHERE id = ?').bind(id).first();
  if (!exists) return json({ error: 'Not found' }, 404);
  const hid = data.user.household_id;
  if (b.status === null) {
    await env.DB.prepare('DELETE FROM pantry WHERE household_id = ? AND ingredient_id = ?').bind(hid, id).run();
  } else {
    const soon = b.status !== 'out' && b.use_soon === true ? 1 : 0;
    await env.DB.prepare(
      `INSERT INTO pantry (household_id, ingredient_id, status, use_soon) VALUES (?, ?, ?, ?)
       ON CONFLICT (household_id, ingredient_id) DO UPDATE SET status = excluded.status, use_soon = excluded.use_soon`,
    ).bind(hid, id, b.status, soon).run();
  }
  return json({ ok: true });
};

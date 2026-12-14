import { json, type Data, type Env } from '../../env';
import { Invalid } from '../../validate';
import { dinnerFields } from '../meals';

const owned = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT id FROM core_meals WHERE id = ? AND household_id = ?').bind(id, hid).first();

// PATCH /api/meals/:id { name, minutes, favorite, good_cook_twice, brick_ids } → edit a dinner
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await dinnerFields(env, b);
    await env.DB.batch([
      env.DB.prepare('UPDATE core_meals SET name = ?, minutes = ?, favorite = ?, good_cook_twice = ?, source_url = ? WHERE id = ?').bind(f.name, f.minutes, f.favorite, f.twice, f.source_url, id),
      env.DB.prepare('DELETE FROM core_meal_bricks WHERE core_meal_id = ?').bind(id),
      ...f.ids.map((bid) => env.DB.prepare('INSERT INTO core_meal_bricks (core_meal_id, brick_id) VALUES (?, ?)').bind(id, bid)),
    ]);
    // Make sure the method has a slot for every kind of swap it now offers
    const kinds = [...new Set(f.kinds.map((k) => k.kind))];
    const have = (await env.DB.prepare('SELECT brick_kind FROM core_meal_steps WHERE core_meal_id = ? AND brick_kind IS NOT NULL').bind(id).all<{ brick_kind: string }>()).results.map((r) => r.brick_kind);
    const add = kinds.filter((k) => !have.includes(k));
    if (add.length) {
      const max = await env.DB.prepare('SELECT COALESCE(MAX(seq), 0) AS n FROM core_meal_steps WHERE core_meal_id = ?').bind(id).first<{ n: number }>();
      await env.DB.batch(add.map((k, i) => env.DB.prepare('INSERT INTO core_meal_steps (core_meal_id, seq, brick_kind) VALUES (?, ?, ?)').bind(id, (max?.n ?? 0) + 1 + i, k)));
    }
    return json({ ok: true });
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

// DELETE /api/meals/:id → take it out of the rotation (past plans keep their history)
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  await env.DB.prepare('UPDATE core_meals SET active = 0 WHERE id = ?').bind(id).run();
  return json({ ok: true });
};

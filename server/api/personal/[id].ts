import { json, type Data, type Env } from '../../env';
import { Invalid } from '../../validate';
import { personalFields, usualSwap } from '../personal';

const owned = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT pm.id FROM personal_meals pm JOIN members m ON m.id = pm.member_id WHERE pm.id = ? AND m.household_id = ? AND pm.archived = 0').bind(id, hid).first();

// PATCH /api/personal/:id → edit a breakfast/lunch/snack
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await personalFields(env, data.user.household_id, b);
    await env.DB.batch([
      env.DB.prepare('UPDATE personal_meals SET member_id = ?, slot = ?, name = ?, note = ?, usual = ?, days = ?, tags = ?, shop = ? WHERE id = ?')
        .bind(f.member, f.slot, f.name, f.note, f.usual, f.days, f.tags, f.shop, id),
      ...usualSwap(env, f, id),
      env.DB.prepare('DELETE FROM personal_meal_ingredients WHERE personal_meal_id = ?').bind(id),
      ...f.lines.map((l) => env.DB.prepare('INSERT INTO personal_meal_ingredients (personal_meal_id, ingredient_id, qty, unit) VALUES (?, ?, ?, ?)').bind(id, l.ingredient_id, l.qty, l.unit)),
    ]);
    return json({ ok: true });
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

// DELETE /api/personal/:id → archive it (past logs still show it; it's no longer offered)
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  await env.DB.batch([
    env.DB.prepare('UPDATE personal_meals SET archived = 1, usual = 0 WHERE id = ?').bind(id),
    env.DB.prepare('DELETE FROM personal_picks WHERE personal_meal_id = ?').bind(id),
  ]);
  return json({ ok: true });
};

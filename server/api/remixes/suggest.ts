import { json, type Data, type Env } from '../../env';
import { AiError, suggestRemix } from '../../ai';

// POST /api/remixes/suggest { core_meal_id } → a new draft remix written by Claude
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { core_meal_id?: unknown };
  const mealId = Number(b.core_meal_id);
  try {
    const s = await suggestRemix(env, data.user.household_id, mealId);
    const existing = await env.DB.prepare(
      'SELECT id FROM remixes WHERE core_meal_id = ? AND protein_id IS ? AND veg_id IS ? AND flavor_id IS ? AND carb_id IS ?',
    ).bind(mealId, s.bricks.protein ?? null, s.bricks.veg ?? null, s.bricks.flavor ?? null, s.bricks.carb ?? null).first<{ id: number }>();
    const steps = JSON.stringify(s.steps);
    const id = existing
      ? (await env.DB.prepare(`UPDATE remixes SET title = ?, steps = ?, source = 'ai', status = 'draft' WHERE id = ? RETURNING id`).bind(s.title, steps, existing.id).first<{ id: number }>())!.id
      : (await env.DB.prepare(`INSERT INTO remixes (core_meal_id, protein_id, veg_id, flavor_id, carb_id, title, steps, source, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'ai', 'draft') RETURNING id`)
          .bind(mealId, s.bricks.protein ?? null, s.bricks.veg ?? null, s.bricks.flavor ?? null, s.bricks.carb ?? null, s.title, steps).first<{ id: number }>())!.id;
    return json({ id, title: s.title, why: s.why, steps: s.steps }, 201);
  } catch (e) {
    if (e instanceof AiError) return json({ error: e.message }, 502);
    throw e;
  }
};

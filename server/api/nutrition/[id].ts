import { json, type Data, type Env } from '../../env';
import { fetchFood } from '../../usda';

// PATCH /api/nutrition/:id
//   { fdc_id }        → re-match to that USDA food (find ids at fdc.nal.usda.gov)
//   { unit_grams }    → set grams for units, e.g. {"bag": 142}
//   { status: 'checked' | 'missing' } → mark as looked over, or look it up again
//   { name }          → rename (fix a typo); it stays in every meal that uses it
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, params, request }) => {
  const id = Number(params.id);
  const ing = await env.DB.prepare('SELECT unit_grams FROM ingredients WHERE id = ?').bind(id).first<{ unit_grams: string }>();
  if (!ing) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as { fdc_id?: unknown; unit_grams?: unknown; status?: unknown; name?: unknown };
  if (b.name !== undefined) {
    const name = typeof b.name === 'string' ? b.name.trim() : '';
    if (!name || name.length > 60) return json({ error: 'Name: 1 to 60 characters' }, 400);
    const clash = await env.DB.prepare('SELECT id FROM ingredients WHERE lower(name) = lower(?) AND id != ?').bind(name, id).first();
    if (clash) return json({ error: `There's already a food called ${name}` }, 409);
    await env.DB.prepare('UPDATE ingredients SET name = ? WHERE id = ?').bind(name, id).run();
  }
  let grams = JSON.parse(ing.unit_grams || '{}') as Record<string, number>;

  if (b.unit_grams !== undefined) {
    if (typeof b.unit_grams !== 'object' || b.unit_grams === null) return json({ error: 'unit_grams must be an object' }, 400);
    for (const [u, g] of Object.entries(b.unit_grams as Record<string, unknown>)) {
      if (!/^[a-z]{1,8}$/.test(u)) return json({ error: `Bad unit ${u}` }, 400);
      if (g === null) { delete grams[u]; continue; }
      if (typeof g !== 'number' || !(g > 0 && g < 20000)) return json({ error: `Grams for ${u} must be a positive number` }, 400);
      grams[u] = Math.round(g * 10) / 10;
    }
    await env.DB.prepare('UPDATE ingredients SET unit_grams = ? WHERE id = ?').bind(JSON.stringify(grams), id).run();
  }
  if (b.fdc_id !== undefined) {
    const fdc = Number(b.fdc_id);
    if (!Number.isInteger(fdc) || fdc <= 0) return json({ error: 'fdc_id must be a number' }, 400);
    if (!env.USDA_API_KEY) return json({ error: 'No USDA key yet' }, 400);
    try {
      const m = await fetchFood(env.USDA_API_KEY, fdc);
      grams = { ...m.unit_grams, ...grams };
      await env.DB.prepare(`UPDATE ingredients SET fdc_id = ?, fdc_desc = ?, nutrients = ?, unit_grams = ?, nutrition_status = 'checked' WHERE id = ?`)
        .bind(m.fdc_id, m.description, JSON.stringify(m.nutrients), JSON.stringify(grams), id).run();
    } catch (e) { return json({ error: e instanceof Error ? e.message : 'USDA lookup failed' }, 502); }
  }
  if (b.status === 'checked' || b.status === 'missing') {
    await env.DB.prepare('UPDATE ingredients SET nutrition_status = ? WHERE id = ?').bind(b.status, id).run();
  }
  return json({ ok: true });
};

// DELETE /api/nutrition/:id → remove a food nothing uses (a typo, a one-off). Refused while a meal uses it.
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, params }) => {
  const id = Number(params.id);
  const [bricks, meals, logs, versions] = await env.DB.batch([
    env.DB.prepare('SELECT DISTINCT b.name FROM brick_ingredients bi JOIN bricks b ON b.id = bi.brick_id WHERE bi.ingredient_id = ?').bind(id),
    env.DB.prepare('SELECT DISTINCT pm.name FROM personal_meal_ingredients pmi JOIN personal_meals pm ON pm.id = pmi.personal_meal_id WHERE pmi.ingredient_id = ? AND pm.archived = 0').bind(id),
    env.DB.prepare('SELECT COUNT(*) AS n FROM day_log WHERE ingredient_id = ?').bind(id),
    env.DB.prepare('SELECT DISTINCT r.title AS name FROM remix_ingredients ri JOIN remixes r ON r.id = ri.remix_id WHERE ri.ingredient_id = ?').bind(id),
  ]);
  const usedIn = [...(bricks.results as { name: string }[]), ...(meals.results as { name: string }[]), ...(versions.results as { name: string }[])].map((r) => r.name);
  if (usedIn.length) return json({ error: `Still used in ${usedIn.slice(0, 3).join(', ')}${usedIn.length > 3 ? ` and ${usedIn.length - 3} more` : ''}. Rename it instead, or take it out of those first.` }, 409);
  if ((logs.results[0] as { n: number }).n) return json({ error: 'It was eaten on a past day, so it stays. Rename it if the name is wrong.' }, 409);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pantry WHERE ingredient_id = ?').bind(id),
    env.DB.prepare('DELETE FROM shopping_items WHERE ingredient_id = ?').bind(id),
    env.DB.prepare('DELETE FROM personal_meal_ingredients WHERE ingredient_id = ?').bind(id), // only archived meals are left
    env.DB.prepare('DELETE FROM ingredients WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
};

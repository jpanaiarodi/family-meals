import { json, type Data, type Env } from '../../env';
import { fetchFood } from '../../usda';

// PATCH /api/nutrition/:id
//   { fdc_id }        → re-match to that USDA food (find ids at fdc.nal.usda.gov)
//   { unit_grams }    → set grams for units, e.g. {"bag": 142}
//   { status: 'checked' | 'missing' } → mark as looked over, or look it up again
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, params, request }) => {
  const id = Number(params.id);
  const ing = await env.DB.prepare('SELECT unit_grams FROM ingredients WHERE id = ?').bind(id).first<{ unit_grams: string }>();
  if (!ing) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as { fdc_id?: unknown; unit_grams?: unknown; status?: unknown };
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

import { json, type Data, type Env } from '../../env';
import { lookup } from '../../usda';

const BATCH = 12; // two USDA calls each; stays well under Cloudflare's per-request limit

// POST /api/nutrition/lookup → match the next few ingredients that have no USDA data yet.
// The app calls it again until "remaining" is 0.
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env }) => {
  const key = env.USDA_API_KEY;
  if (!key) return json({ error: 'No USDA key yet. Run: npx wrangler secret put USDA_API_KEY' }, 400);
  const used = 'id IN (SELECT ingredient_id FROM brick_ingredients UNION SELECT ingredient_id FROM personal_meal_ingredients)';
  const { results } = await env.DB.prepare(
    `SELECT id, name, unit_grams FROM ingredients WHERE nutrition_status = 'missing' AND ${used} ORDER BY id LIMIT ?`,
  ).bind(BATCH).all<{ id: number; name: string; unit_grams: string }>();

  const done: { name: string; matched: string | null }[] = [];
  for (const ing of results) {
    try {
      const m = await lookup(key, ing.name);
      if (!m) {
        await env.DB.prepare(`UPDATE ingredients SET nutrition_status = 'none' WHERE id = ?`).bind(ing.id).run();
        done.push({ name: ing.name, matched: null });
        continue;
      }
      // Package sizes you set win over USDA portions
      const grams = { ...m.unit_grams, ...JSON.parse(ing.unit_grams || '{}') };
      await env.DB.prepare(
        `UPDATE ingredients SET fdc_id = ?, fdc_desc = ?, nutrients = ?, unit_grams = ?, nutrition_status = 'matched' WHERE id = ?`,
      ).bind(m.fdc_id, m.description, JSON.stringify(m.nutrients), JSON.stringify(grams), ing.id).run();
      done.push({ name: ing.name, matched: m.description });
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : 'USDA lookup failed', done }, 502);
    }
  }
  const left = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ingredients WHERE nutrition_status = 'missing' AND ${used}`).first<{ n: number }>();
  return json({ done, remaining: left?.n ?? 0 });
};

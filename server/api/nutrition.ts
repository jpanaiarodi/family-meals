import { json, type Data, type Env } from '../env';
import type { NutritionRow } from '../../shared/types';
import { problem } from '../today';

const UNIVERSAL = new Set(['lb', 'oz', 'g']);

// GET /api/nutrition → every food the app knows, with its USDA data
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.name, i.nutrition_status AS status, i.fdc_id, i.fdc_desc, i.nutrients, i.unit_grams,
            (SELECT json_group_array(DISTINCT unit) FROM (
               SELECT unit FROM brick_ingredients WHERE ingredient_id = i.id
               UNION SELECT unit FROM personal_meal_ingredients WHERE ingredient_id = i.id
               UNION SELECT unit FROM remix_ingredients WHERE ingredient_id = i.id)) AS units
       FROM ingredients i
      ORDER BY CASE i.nutrition_status WHEN 'missing' THEN 0 WHEN 'none' THEN 1 WHEN 'matched' THEN 2 ELSE 3 END, i.name`,
  ).all<{ id: number; name: string; status: NutritionRow['status']; fdc_id: number | null; fdc_desc: string | null; nutrients: string | null; unit_grams: string; units: string }>();
  // The most of each food any one dinner or meal uses, to spot weights that can't be right
  const most = new Map((await env.DB.prepare(
    `SELECT ingredient_id, unit, MAX(qty) AS qty FROM (SELECT ingredient_id, unit, qty FROM brick_ingredients UNION ALL SELECT ingredient_id, unit, qty FROM personal_meal_ingredients UNION ALL SELECT ingredient_id, unit, qty FROM remix_ingredients) GROUP BY ingredient_id, unit`,
  ).all<{ ingredient_id: number; unit: string; qty: number }>()).results.map((r) => [`${r.ingredient_id}|${r.unit}`, r.qty]));
  const rows: NutritionRow[] = results.map((r) => {
    const unit_grams = JSON.parse(r.unit_grams || '{}') as Record<string, number>;
    const units_used = (JSON.parse(r.units || '[]') as (string | null)[]).filter((u): u is string => !!u);
    return {
      id: r.id, name: r.name, status: r.status, fdc_id: r.fdc_id, fdc_desc: r.fdc_desc,
      nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams, units_used,
      units_missing: units_used.filter((u) => !UNIVERSAL.has(u) && !unit_grams[u]),
      units_suspect: [] as string[], nutrients_suspect: false,
    };
  });
  for (const r of rows) {
    if (!r.nutrients) continue;
    const ing = { name: r.name, nutrients: r.nutrients, unit_grams: r.unit_grams };
    r.nutrients_suspect = problem('g', ing) === 'check this food';
    if (!r.nutrients_suspect) r.units_suspect = r.units_used.filter((u) => r.unit_grams[u] && problem(u, ing, most.get(`${r.id}|${u}`) ?? 1) === 'check this food');
  }
  rows.sort((a, b) => Number(b.nutrients_suspect || b.units_suspect.length > 0) - Number(a.nutrients_suspect || a.units_suspect.length > 0));
  return json(rows);
};

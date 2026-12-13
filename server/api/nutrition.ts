import { json, type Data, type Env } from '../env';
import type { NutritionRow } from '../../shared/types';

const UNIVERSAL = new Set(['lb', 'oz', 'g']);

// GET /api/nutrition → every ingredient used in a recipe or meal, with its USDA data
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.name, i.nutrition_status AS status, i.fdc_id, i.fdc_desc, i.nutrients, i.unit_grams,
            (SELECT json_group_array(DISTINCT unit) FROM (
               SELECT unit FROM brick_ingredients WHERE ingredient_id = i.id
               UNION SELECT unit FROM personal_meal_ingredients WHERE ingredient_id = i.id)) AS units
       FROM ingredients i
      WHERE i.id IN (SELECT ingredient_id FROM brick_ingredients UNION SELECT ingredient_id FROM personal_meal_ingredients)
      ORDER BY CASE i.nutrition_status WHEN 'missing' THEN 0 WHEN 'none' THEN 1 WHEN 'matched' THEN 2 ELSE 3 END, i.name`,
  ).all<{ id: number; name: string; status: NutritionRow['status']; fdc_id: number | null; fdc_desc: string | null; nutrients: string | null; unit_grams: string; units: string }>();
  const rows: NutritionRow[] = results.map((r) => {
    const unit_grams = JSON.parse(r.unit_grams || '{}') as Record<string, number>;
    const units_used = (JSON.parse(r.units || '[]') as (string | null)[]).filter((u): u is string => !!u);
    return {
      id: r.id, name: r.name, status: r.status, fdc_id: r.fdc_id, fdc_desc: r.fdc_desc,
      nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams, units_used,
      units_missing: units_used.filter((u) => !UNIVERSAL.has(u) && !unit_grams[u]),
    };
  });
  return json(rows);
};

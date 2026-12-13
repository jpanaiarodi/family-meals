import { json, type Data, type Env } from '../env';
import type { PantryItem } from '../../shared/types';

// GET /api/pantry → every ingredient, with its pantry status if you track it
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data }) => {
  const { results } = await env.DB.prepare(
    `SELECT i.id AS ingredient_id, i.name, COALESCE(i.aisle, 'Other') AS section, p.status, COALESCE(p.use_soon, 0) AS use_soon
       FROM ingredients i LEFT JOIN pantry p ON p.ingredient_id = i.id AND p.household_id = ?
      ORDER BY i.aisle, i.name`,
  ).bind(data.user.household_id).all<Omit<PantryItem, 'use_soon'> & { use_soon: number }>();
  return json(results.map((r) => ({ ...r, use_soon: !!r.use_soon })));
};

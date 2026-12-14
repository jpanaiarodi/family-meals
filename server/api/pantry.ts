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

/** "Eggs", "egg", " EGGS " all match the same food. */
const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(ies)$/, 'y').replace(/(es|s)$/, '');

// POST /api/pantry/bulk { names: ["eggs", "rice", …] } → mark each as "have"; foods the app doesn't know yet are added (section Other)
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { names?: unknown };
  if (!Array.isArray(b.names) || !b.names.length || b.names.length > 100) return json({ error: 'Give 1 to 100 items' }, 400);
  const names = [...new Map((b.names as unknown[])
    .filter((n): n is string => typeof n === 'string' && !!n.trim() && n.trim().length <= 60)
    .map((n) => [key(n), n.trim()])).values()];
  if (!names.length) return json({ error: 'No items to add' }, 400);
  const hid = data.user.household_id;
  const all = (await env.DB.prepare('SELECT id, name FROM ingredients').all<{ id: number; name: string }>()).results;
  const byKey = new Map(all.map((i) => [key(i.name), i]));
  const giant = await env.DB.prepare(`SELECT id FROM stores WHERE household_id = ? AND name = 'Giant' ORDER BY id LIMIT 1`).bind(hid).first<{ id: number }>();

  const matched: string[] = []; const added: string[] = [];
  const ids: number[] = [];
  for (const n of names) {
    const hit = byKey.get(key(n));
    if (hit) { matched.push(hit.name); ids.push(hit.id); continue; }
    const name = n.charAt(0).toUpperCase() + n.slice(1);
    const row = await env.DB.prepare(`INSERT INTO ingredients (name, aisle, store_id) VALUES (?, 'Other', ?) RETURNING id`)
      .bind(name, giant?.id ?? null).first<{ id: number }>();
    added.push(name); ids.push(row!.id); byKey.set(key(n), { id: row!.id, name });
  }
  await env.DB.batch(ids.map((id) => env.DB.prepare(
    `INSERT INTO pantry (household_id, ingredient_id, status, use_soon) VALUES (?, ?, 'have', 0)
     ON CONFLICT (household_id, ingredient_id) DO UPDATE SET status = 'have'`,
  ).bind(hid, id)));
  return json({ matched, added });
};

import { json, type Data, type Env } from '../env';
import { SECTIONS } from '../../shared/types';
import { Invalid, text } from '../validate';

// POST /api/ingredients { name, section, store_id? } → a new food (or the existing one with that name).
// Its nutrition gets looked up from USDA on the Nutrition data screen.
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { name?: unknown; section?: unknown; store_id?: unknown };
  try {
    const name = text(b.name, 60, 'Name');
    const section = (SECTIONS as readonly string[]).includes(b.section as string) ? (b.section as string) : 'Other';
    const existing = await env.DB.prepare('SELECT id, name FROM ingredients WHERE lower(name) = lower(?)').bind(name).first<{ id: number; name: string }>();
    if (existing) return json(existing);
    // Store: the one picked (if it's this household's), otherwise Giant
    const hid = data.user.household_id;
    const picked = b.store_id == null ? null
      : await env.DB.prepare('SELECT id FROM stores WHERE id = ? AND household_id = ?').bind(Number(b.store_id), hid).first<{ id: number }>();
    const store = picked ?? await env.DB.prepare(`SELECT id FROM stores WHERE household_id = ? AND name = 'Giant' ORDER BY id LIMIT 1`).bind(hid).first<{ id: number }>();
    const row = await env.DB.prepare(`INSERT INTO ingredients (name, aisle, store_id) VALUES (?, ?, ?) RETURNING id, name`)
      .bind(name, section, store?.id ?? null).first<{ id: number; name: string }>();
    return json(row, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

import { json, type Data, type Env } from '../env';
import { SECTIONS } from '../../shared/types';
import { Invalid, text } from '../validate';

// POST /api/ingredients { name, section } → a new food (or the existing one with that name).
// Its nutrition gets looked up from USDA on the Nutrition data screen.
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, request }) => {
  const b = (await request.json().catch(() => ({}))) as { name?: unknown; section?: unknown };
  try {
    const name = text(b.name, 60, 'Name');
    const section = (SECTIONS as readonly string[]).includes(b.section as string) ? (b.section as string) : 'Other';
    const existing = await env.DB.prepare('SELECT id, name FROM ingredients WHERE lower(name) = lower(?)').bind(name).first<{ id: number; name: string }>();
    if (existing) return json(existing);
    const row = await env.DB.prepare(`INSERT INTO ingredients (name, aisle) VALUES (?, ?) RETURNING id, name`).bind(name, section).first<{ id: number; name: string }>();
    return json(row, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

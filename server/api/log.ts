import { json, type Data, type Env } from '../env';

const SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'];
const UNITS = /^[a-z]{1,8}$/;

// POST /api/log { member_id, date, slot, action: swap | skip | extra, personal_meal_id? | leftover_of? | ingredient_id+qty+unit? | note? }
// leftover_of: a dinner (plan day id) cooked earlier that week, eaten again as this meal
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const hid = data.user.household_id;
  const member = Number(b.member_id);
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return json({ error: 'date required' }, 400);
  if (!SLOTS.includes(b.slot as string)) return json({ error: 'slot must be breakfast, lunch, snack or dinner' }, 400);
  if (!['swap', 'skip', 'extra'].includes(b.action as string)) return json({ error: 'action must be swap, skip or extra' }, 400);
  if (!(await env.DB.prepare('SELECT id FROM members WHERE id = ? AND household_id = ?').bind(member, hid).first())) return json({ error: 'Not found' }, 404);

  let pm: number | null = null, left: number | null = null, ing: number | null = null, qty: number | null = null, unit: string | null = null, note: string | null = null;
  if (b.action !== 'skip') {
    if (b.leftover_of != null) {
      left = Number(b.leftover_of);
      const src = await env.DB.prepare(`SELECT date FROM plan_days WHERE id = ? AND household_id = ? AND kind = 'cook'`).bind(left, hid).first<{ date: string }>();
      if (!src) return json({ error: 'That dinner isn\'t on the plan' }, 404);
      const days = (Date.parse(b.date) - Date.parse(src.date)) / 864e5;
      if (days < 0 || days > 6) return json({ error: 'Leftovers come from a dinner earlier in the week' }, 400);
    } else if (b.personal_meal_id != null) {
      pm = Number(b.personal_meal_id);
      const ok = await env.DB.prepare('SELECT pm.id FROM personal_meals pm JOIN members m ON m.id = pm.member_id WHERE pm.id = ? AND m.household_id = ?').bind(pm, hid).first();
      if (!ok) return json({ error: 'Meal not found' }, 404);
    } else if (b.ingredient_id != null) {
      ing = Number(b.ingredient_id); qty = Number(b.qty); unit = String(b.unit ?? '');
      if (!(qty > 0 && qty < 10000) || !UNITS.test(unit)) return json({ error: 'Give an amount and a unit' }, 400);
      if (!(await env.DB.prepare('SELECT id FROM ingredients WHERE id = ?').bind(ing).first())) return json({ error: 'Ingredient not found' }, 404);
    } else if (typeof b.note === 'string' && b.note.trim()) {
      note = b.note.trim().slice(0, 80);
    } else return json({ error: 'Pick a meal, an ingredient, or type what it was' }, 400);
  }
  // One swap or skip per meal: a new one replaces the old
  const writes = [];
  if (b.action !== 'extra') writes.push(env.DB.prepare(`DELETE FROM day_log WHERE member_id = ? AND date = ? AND slot = ? AND action IN ('swap','skip')`).bind(member, b.date, b.slot));
  writes.push(env.DB.prepare(`INSERT INTO day_log (member_id, date, slot, action, personal_meal_id, leftover_of, ingredient_id, qty, unit, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(member, b.date, b.slot, b.action, pm, left, ing, qty, unit, note));
  await env.DB.batch(writes);
  return json({ ok: true }, 201);
};

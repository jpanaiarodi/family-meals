import { json, type Data, type Env } from '../env';
import type { IngredientLine, PersonalMeal, PersonalWeek } from '../../shared/types';
import { Invalid, ingredientLines, text } from '../validate';
import { weekDates } from '../week';

type Row = Omit<PersonalMeal, 'usual' | 'shop' | 'tags' | 'picked' | 'ingredients'> & { usual: number; shop: number; tags: string; picked: number };

// GET /api/personal?week= → everyone's breakfast/lunch/snack meals, with this week's picks
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const week_of = weekDates(new URL(request.url).searchParams.get('week'))[0];
  const { results } = await env.DB.prepare(
    `SELECT pm.id, pm.member_id, pm.slot, pm.name, pm.note, pm.usual, pm.days, pm.tags, pm.shop,
            EXISTS (SELECT 1 FROM personal_picks pp WHERE pp.personal_meal_id = pm.id AND pp.week_of = ?) AS picked
       FROM personal_meals pm JOIN members m ON m.id = pm.member_id
      WHERE m.household_id = ? AND pm.archived = 0
      ORDER BY pm.member_id, CASE pm.slot WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 ELSE 2 END, pm.usual DESC, pm.id`,
  ).bind(week_of, data.user.household_id).all<Row>();
  const lines = (await env.DB.prepare(
    `SELECT pmi.personal_meal_id, pmi.ingredient_id, pmi.qty, pmi.unit, i.name FROM personal_meal_ingredients pmi
       JOIN ingredients i ON i.id = pmi.ingredient_id JOIN personal_meals pm ON pm.id = pmi.personal_meal_id
       JOIN members m ON m.id = pm.member_id WHERE m.household_id = ?`,
  ).bind(data.user.household_id).all<IngredientLine & { personal_meal_id: number }>()).results;
  const meals: PersonalMeal[] = results.map((m) => ({
    ...m, usual: !!m.usual, shop: !!m.shop, picked: !!m.picked, tags: JSON.parse(m.tags || '[]'),
    ingredients: lines.filter((l) => l.personal_meal_id === m.id).map(({ ingredient_id, qty, unit, name }) => ({ ingredient_id, qty, unit, name })),
  }));
  const out: PersonalWeek = { week_of, meals };
  return json(out);
};

/** Check a personal meal's fields. */
export async function personalFields(env: Env, hid: number, b: Record<string, unknown>) {
  const member = Number(b.member_id);
  if (!(await env.DB.prepare('SELECT id FROM members WHERE id = ? AND household_id = ?').bind(member, hid).first())) throw new Invalid('Pick who it is for');
  if (!['breakfast', 'lunch', 'snack'].includes(b.slot as string)) throw new Invalid('Pick breakfast, lunch or snack');
  if (!['daily', 'weekdays', 'weekends'].includes(b.days as string)) throw new Invalid('Pick every day, weekdays or weekends');
  const tags = Array.isArray(b.tags) ? (b.tags as unknown[]).filter((t): t is string => typeof t === 'string' && !!t.trim()).map((t) => t.trim().slice(0, 24)).slice(0, 4) : [];
  const shop = b.shop !== false;
  return {
    member, slot: b.slot as string, days: b.days as string, name: text(b.name, 60, 'Name'),
    note: typeof b.note === 'string' && b.note.trim() ? b.note.trim().slice(0, 120) : null,
    usual: b.usual ? 1 : 0, shop: shop ? 1 : 0, tags: JSON.stringify(tags),
    lines: await ingredientLines(env, b.ingredients ?? [], false),
  };
}

/** Saving a new usual for a slot makes the old usual an idea. */
export const usualSwap = (env: Env, f: { member: number; slot: string; usual: number }, exceptId: number) =>
  f.usual ? [env.DB.prepare('UPDATE personal_meals SET usual = 0 WHERE member_id = ? AND slot = ? AND id != ?').bind(f.member, f.slot, exceptId)] : [];

// POST /api/personal { member_id, slot, name, note, days, usual, shop, tags, ingredients } → a new breakfast/lunch/snack
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await personalFields(env, data.user.household_id, b);
    const row = await env.DB.prepare(
      `INSERT INTO personal_meals (member_id, slot, name, note, usual, days, tags, shop) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    ).bind(f.member, f.slot, f.name, f.note, f.usual, f.days, f.tags, f.shop).first<{ id: number }>();
    const id = row!.id;
    await env.DB.batch([
      ...usualSwap(env, f, id),
      ...f.lines.map((l) => env.DB.prepare('INSERT INTO personal_meal_ingredients (personal_meal_id, ingredient_id, qty, unit) VALUES (?, ?, ?, ?)').bind(id, l.ingredient_id, l.qty, l.unit)),
    ]);
    return json({ id }, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

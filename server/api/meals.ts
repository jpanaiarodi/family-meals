import { json, type Data, type Env } from '../env';
import type { Brick, BrickKind, CoreMeal } from '../../shared/types';
import { Invalid, text, url } from '../validate';
import { DINNER_LINES } from '../dinner-lines';
import { howText, loadMethod, versionSteps } from '../method-steps';

type MealRow = { id: number; slot_no: number; name: string; minutes: number | null; favorite: number; good_cook_twice: number; source_url: string | null };

// GET /api/meals → the core rotation with each meal's swappable bricks and remixes
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data }) => {
  const hid = data.user.household_id;
  const [meals, bricks, remixes, named, vlines] = await env.DB.batch([
    env.DB.prepare('SELECT id, slot_no, name, minutes, favorite, good_cook_twice, source_url FROM core_meals WHERE household_id = ? AND active = 1 ORDER BY slot_no').bind(hid),
    env.DB.prepare(
      `SELECT cmb.core_meal_id, b.id, b.kind, b.name FROM core_meal_bricks cmb
         JOIN bricks b ON b.id = cmb.brick_id JOIN core_meals c ON c.id = cmb.core_meal_id
        WHERE c.household_id = ? ORDER BY b.kind, b.name`).bind(hid),
    env.DB.prepare(
      `SELECT r.core_meal_id, r.id, r.title, r.last_made, r.status, r.source FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
        WHERE c.household_id = ? AND r.status != 'retired' AND r.named = 0 ORDER BY r.id`).bind(hid),
    env.DB.prepare(
      `SELECT r.core_meal_id, r.id, r.title, r.last_made, r.source_url, r.steps, r.protein_id, r.veg_id, r.flavor_id, r.carb_id
         FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
        WHERE c.household_id = ? AND r.named = 1 AND r.status != 'retired' ORDER BY lower(r.title)`).bind(hid),
    env.DB.prepare(
      `SELECT x.remix_id, x.ingredient_id, SUM(x.qty) AS qty, x.unit, x.side, i.name FROM (${DINNER_LINES}) x JOIN ingredients i ON i.id = x.ingredient_id
         JOIN remixes r ON r.id = x.remix_id JOIN core_meals c ON c.id = r.core_meal_id
        WHERE c.household_id = ? AND r.named = 1 GROUP BY x.remix_id, x.ingredient_id, x.unit, x.side ORDER BY i.name`).bind(hid),
  ]);
  const method = await loadMethod(env.DB, hid);
  type NamedRow = { core_meal_id: number; id: number; title: string; last_made: string | null; source_url: string | null; steps: string | null;
    protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null };
  const vl = vlines.results as { remix_id: number; ingredient_id: number; qty: number; unit: string; side: number; name: string }[];
  const line = ({ ingredient_id, qty, unit, name }: (typeof vl)[number]) => ({ ingredient_id, qty: Math.round(qty * 100) / 100, unit, name });
  const versions = (named.results as NamedRow[]).map((v) => ({
    core_meal_id: v.core_meal_id,
    v: { id: v.id, title: v.title, source_url: v.source_url, last_made: v.last_made, how: howText(versionSteps(v, method)),
      ingredients: vl.filter((l) => l.remix_id === v.id && !l.side).map(line),
      sides: vl.filter((l) => l.remix_id === v.id && l.side).map(line) },
  }));
  const b = bricks.results as (Brick & { core_meal_id: number })[];
  const r = remixes.results as (CoreMeal['remixes'][number] & { core_meal_id: number })[];
  const out: CoreMeal[] = (meals.results as MealRow[]).map((m) => ({
    ...m,
    favorite: !!m.favorite,
    good_cook_twice: !!m.good_cook_twice,
    source_url: m.source_url,
    bricks: b.filter((x) => x.core_meal_id === m.id).map(({ id, kind, name }) => ({ id, kind, name })),
    remixes: r.filter((x) => x.core_meal_id === m.id).map(({ id, title, last_made, status, source }) => ({ id, title, last_made, status, source })),
    versions: versions.filter((x) => x.core_meal_id === m.id).map((x) => x.v),
  }));
  return json(out);
};

const ORDER: BrickKind[] = ['carb', 'protein', 'veg', 'flavor'];

/** Check a dinner's fields; returns the cleaned values. */
export async function dinnerFields(env: Env, b: Record<string, unknown>) {
  const name = text(b.name, 60, 'Name');
  const minutes = b.minutes == null || b.minutes === '' ? null : Number(b.minutes);
  if (minutes != null && !(Number.isInteger(minutes) && minutes > 0 && minutes <= 600)) throw new Invalid('Minutes must be a whole number');
  if (!Array.isArray(b.brick_ids)) throw new Invalid('brick_ids must be a list');
  const ids = [...new Set((b.brick_ids as unknown[]).map(Number))];
  const ph = ids.map(() => '?').join(',');
  const kinds = ids.length ? (await env.DB.prepare(`SELECT id, kind FROM bricks WHERE id IN (${ph})`).bind(...ids).all<{ id: number; kind: BrickKind }>()).results : [];
  if (kinds.length !== ids.length) throw new Invalid('One of those swaps no longer exists');
  // No protein is fine when the dinner's named versions carry their own ingredients (Soups → Chili, Lentil soup)
  return { name, minutes, favorite: b.favorite ? 1 : 0, twice: b.good_cook_twice ? 1 : 0, ids, kinds, source_url: url(b.source_url) };
}

/** A simple method for a new dinner: carb, protein, veg, flavor, serve. Edit it from any recipe. */
export const defaultMethod = (env: Env, mealId: number, kinds: { kind: BrickKind }[]) => {
  const present = ORDER.filter((k) => kinds.some((x) => x.kind === k));
  return [
    env.DB.prepare('DELETE FROM core_meal_steps WHERE core_meal_id = ?').bind(mealId),
    ...present.map((k, i) => env.DB.prepare('INSERT INTO core_meal_steps (core_meal_id, seq, brick_kind) VALUES (?, ?, ?)').bind(mealId, i + 1, k)),
    env.DB.prepare('INSERT INTO core_meal_steps (core_meal_id, seq, title, text) VALUES (?, ?, ?, ?)').bind(mealId, present.length + 1, 'Serve', 'Plate it up.'),
  ];
};

// POST /api/meals { name, minutes, favorite, good_cook_twice, brick_ids } → a new dinner in the rotation
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await dinnerFields(env, b);
    const hid = data.user.household_id;
    const row = await env.DB.prepare(
      `INSERT INTO core_meals (household_id, slot_no, name, minutes, favorite, good_cook_twice, source_url)
       VALUES (?, (SELECT COALESCE(MAX(slot_no), 0) + 1 FROM core_meals WHERE household_id = ?), ?, ?, ?, ?, ?) RETURNING id`,
    ).bind(hid, hid, f.name, f.minutes, f.favorite, f.twice, f.source_url).first<{ id: number }>();
    const id = row!.id;
    await env.DB.batch([
      ...f.ids.map((bid) => env.DB.prepare('INSERT INTO core_meal_bricks (core_meal_id, brick_id) VALUES (?, ?)').bind(id, bid)),
      ...defaultMethod(env, id, f.kinds),
    ]);
    return json({ id }, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

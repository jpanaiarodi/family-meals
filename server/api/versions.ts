// Named versions of a dinner: Soups → Chili, Chicken noodle soup, Lentil soup.
import { json, type Data, type Env } from '../env';
import { KIND_LABEL, type BrickKind, type EditableStep } from '../../shared/types';
import { Invalid, ingredientLines, text, url } from '../validate';

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];

const ownedMeal = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT id FROM core_meals WHERE id = ? AND household_id = ? AND active = 1').bind(id, hid).first();
const ownedVersion = (env: Env, id: number, hid: number) =>
  env.DB.prepare(`SELECT r.id, r.core_meal_id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
                  WHERE r.id = ? AND c.household_id = ? AND r.named = 1`).bind(id, hid).first<{ id: number; core_meal_id: number }>();

/** "How to make it": one step per line (or blank for none). */
function howSteps(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > 4000) throw new Invalid('How to make it: up to 4000 characters');
  const lines = v.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 30);
  if (!lines.length) return null;
  const steps: EditableStep[] = lines.map((t, i) => ({ title: lines.length > 1 ? `Step ${i + 1}` : 'Make it', text: t, timer_min: null }));
  return JSON.stringify(steps);
}

async function fields(env: Env, mealId: number, b: Record<string, unknown>) {
  const title = text(b.title, 80, 'Name');
  const source_url = url(b.source_url);
  const picked = (b.bricks ?? {}) as Record<string, unknown>;
  const allowed = (await env.DB.prepare('SELECT b.id, b.kind FROM core_meal_bricks cmb JOIN bricks b ON b.id = cmb.brick_id WHERE cmb.core_meal_id = ?')
    .bind(mealId).all<{ id: number; kind: BrickKind }>()).results;
  const bricks = KINDS.map((k) => {
    const v = picked[k];
    if (v == null || v === '') return null;
    const id = Number(v);
    if (!allowed.some((a) => a.id === id && a.kind === k)) throw new Invalid(`That ${KIND_LABEL[k].toLowerCase()} isn't one of this dinner's swaps`);
    return id;
  });
  const lines = await ingredientLines(env, b.ingredients ?? [], false);
  if (!lines.length && bricks.every((x) => x == null)) throw new Invalid('Add some ingredients or pick a swap, so it can go on the shopping list');
  return { title, source_url, bricks, lines, steps: howSteps(b.how) };
}

// POST /api/meals/:id/versions { title, source_url, bricks: {protein, veg, flavor, carb}, ingredients, how }
export const onRequestPost: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const mealId = Number(params.id);
  if (!(await ownedMeal(env, mealId, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await fields(env, mealId, b);
    const dup = await env.DB.prepare(`SELECT 1 FROM remixes WHERE core_meal_id = ? AND named = 1 AND status != 'retired' AND lower(title) = lower(?)`).bind(mealId, f.title).first();
    if (dup) return json({ error: `There's already a version called ${f.title}` }, 409);
    const row = await env.DB.prepare(
      `INSERT INTO remixes (core_meal_id, protein_id, veg_id, flavor_id, carb_id, title, steps, source, status, source_url, named)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'mine', 'approved', ?, 1) RETURNING id`,
    ).bind(mealId, ...f.bricks, f.title, f.steps, f.source_url).first<{ id: number }>();
    const id = row!.id;
    if (f.lines.length) await env.DB.batch(f.lines.map((l) => env.DB.prepare('INSERT INTO remix_ingredients (remix_id, ingredient_id, qty, unit) VALUES (?, ?, ?, ?)').bind(id, l.ingredient_id, l.qty, l.unit)));
    return json({ id }, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

// PUT /api/versions/:id → edit a version (same fields)
export const onRequestPut: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const v = await ownedVersion(env, id, data.user.household_id);
  if (!v) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const f = await fields(env, v.core_meal_id, b);
    const dup = await env.DB.prepare(`SELECT 1 FROM remixes WHERE core_meal_id = ? AND named = 1 AND status != 'retired' AND lower(title) = lower(?) AND id != ?`).bind(v.core_meal_id, f.title, id).first();
    if (dup) return json({ error: `There's already a version called ${f.title}` }, 409);
    await env.DB.batch([
      env.DB.prepare('UPDATE remixes SET protein_id = ?, veg_id = ?, flavor_id = ?, carb_id = ?, title = ?, steps = ?, source_url = ? WHERE id = ?')
        .bind(...f.bricks, f.title, f.steps, f.source_url, id),
      env.DB.prepare('DELETE FROM remix_ingredients WHERE remix_id = ?').bind(id),
      ...f.lines.map((l) => env.DB.prepare('INSERT INTO remix_ingredients (remix_id, ingredient_id, qty, unit) VALUES (?, ?, ?, ?)').bind(id, l.ingredient_id, l.qty, l.unit)),
    ]);
    return json({ ok: true });
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

// DELETE /api/versions/:id → remove a version (nights it was planned keep their recipe)
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const id = Number(params.id);
  if (!(await ownedVersion(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const used = await env.DB.prepare('SELECT 1 FROM plan_days WHERE remix_id = ? LIMIT 1').bind(id).first();
  if (used) await env.DB.prepare('UPDATE remixes SET named = 0 WHERE id = ?').bind(id).run(); // stays in history; not a thumbs-down
  else await env.DB.batch([
    env.DB.prepare('DELETE FROM remix_ingredients WHERE remix_id = ?').bind(id),
    env.DB.prepare('DELETE FROM remixes WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
};

// PATCH /api/meals/:id/versions-only { on } → plan only your named versions of this dinner
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const mealId = Number(params.id);
  if (!(await ownedMeal(env, mealId, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as { on?: unknown };
  if (typeof b.on !== 'boolean') return json({ error: 'on must be true or false' }, 400);
  await env.DB.prepare('UPDATE core_meals SET versions_only = ? WHERE id = ?').bind(b.on ? 1 : 0, mealId).run();
  return json({ ok: true });
};

import { json, type Data, type Env } from '../env';
import type { BrickFull, BrickKind, EditableStep } from '../../shared/types';
import { Invalid, ingredientLines, text } from '../validate';

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];

// GET /api/bricks → every swap, with what goes in it and how it cooks
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env }) => {
  const [bricks, ings, steps] = await env.DB.batch([
    env.DB.prepare('SELECT id, kind, name FROM bricks ORDER BY kind, name'),
    env.DB.prepare('SELECT bi.brick_id, bi.ingredient_id, bi.qty, bi.unit, i.name FROM brick_ingredients bi JOIN ingredients i ON i.id = bi.ingredient_id'),
    env.DB.prepare('SELECT brick_id, title, text, timer_min FROM brick_steps WHERE core_meal_id = 0'),
  ]);
  const out: BrickFull[] = (bricks.results as BrickFull[]).map((b) => ({
    ...b,
    ingredients: (ings.results as { brick_id: number; ingredient_id: number; qty: number; unit: string; name: string }[])
      .filter((i) => i.brick_id === b.id).map(({ ingredient_id, qty, unit, name }) => ({ ingredient_id, qty, unit, name })),
    step: (steps.results as (EditableStep & { brick_id: number })[]).find((s) => s.brick_id === b.id) ?? null,
  }));
  return json(out);
};

// POST /api/bricks { kind, name, ingredients: [...] (for 3 plates), step: { title, text, timer_min } } → a new swap
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, request }) => {
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (!KINDS.includes(b.kind as BrickKind)) throw new Invalid('Pick protein, veg, flavor or starch');
    const name = text(b.name, 40, 'Name');
    const lines = await ingredientLines(env, b.ingredients, true);
    const st = (b.step ?? {}) as Record<string, unknown>;
    const title = text(st.title || `Cook the ${name.toLowerCase()}`, 80, 'Step title');
    const how = typeof st.text === 'string' ? st.text.trim().slice(0, 1000) : '';
    const timer = Number(st.timer_min);
    const dupe = await env.DB.prepare('SELECT id FROM bricks WHERE kind = ? AND lower(name) = lower(?)').bind(b.kind, name).first();
    if (dupe) throw new Invalid(`There's already a ${b.kind} called ${name}`);
    const row = await env.DB.prepare('INSERT INTO bricks (kind, name) VALUES (?, ?) RETURNING id').bind(b.kind, name).first<{ id: number }>();
    const id = row!.id;
    await env.DB.batch([
      ...lines.map((l) => env.DB.prepare('INSERT INTO brick_ingredients (brick_id, ingredient_id, qty, unit) VALUES (?, ?, ?, ?)').bind(id, l.ingredient_id, l.qty, l.unit)),
      env.DB.prepare('INSERT INTO brick_steps (brick_id, core_meal_id, title, text, timer_min) VALUES (?, 0, ?, ?, ?)')
        .bind(id, title, how || title, Number.isInteger(timer) && timer > 0 && timer <= 600 ? timer : null),
    ]);
    return json({ id }, 201);
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
};

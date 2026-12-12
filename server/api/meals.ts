import { json, type Data, type Env } from '../env';
import type { Brick, CoreMeal } from '../../shared/types';

type MealRow = { id: number; slot_no: number; name: string; minutes: number | null; favorite: number; good_cook_twice: number };

// GET /api/meals → the core rotation with each meal's swappable bricks and remixes
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data }) => {
  const hid = data.user.household_id;
  const [meals, bricks, remixes] = await env.DB.batch([
    env.DB.prepare('SELECT id, slot_no, name, minutes, favorite, good_cook_twice FROM core_meals WHERE household_id = ? ORDER BY slot_no').bind(hid),
    env.DB.prepare(
      `SELECT cmb.core_meal_id, b.id, b.kind, b.name FROM core_meal_bricks cmb
         JOIN bricks b ON b.id = cmb.brick_id JOIN core_meals c ON c.id = cmb.core_meal_id
        WHERE c.household_id = ? ORDER BY b.kind, b.name`).bind(hid),
    env.DB.prepare(
      `SELECT r.core_meal_id, r.id, r.title, r.last_made FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
        WHERE c.household_id = ? AND r.status != 'retired' ORDER BY r.id`).bind(hid),
  ]);
  const b = bricks.results as (Brick & { core_meal_id: number })[];
  const r = remixes.results as { core_meal_id: number; id: number; title: string | null; last_made: string | null }[];
  const out: CoreMeal[] = (meals.results as MealRow[]).map((m) => ({
    ...m,
    favorite: !!m.favorite,
    good_cook_twice: !!m.good_cook_twice,
    bricks: b.filter((x) => x.core_meal_id === m.id).map(({ id, kind, name }) => ({ id, kind, name })),
    remixes: r.filter((x) => x.core_meal_id === m.id).map(({ id, title, last_made }) => ({ id, title, last_made })),
  }));
  return json(out);
};

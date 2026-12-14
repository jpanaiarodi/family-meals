// Builds a week's shopping list from the dinner plan and everyone's personal meals,
// minus what the pantry already has. Each row remembers who it's for and why.
import type { Env } from './env';
import type { ShoppingItem, ShoppingList } from '../shared/types';
import { daysIn, weekDates } from './week';
import { lunchFactors } from './leftovers';

const WHOLE_UNITS = new Set(['each', 'can', 'box', 'bag', 'tub', 'head', 'loaf', 'pack', 'jar', 'pint', 'block', 'serving']);

/** Round up to something you can buy: whole packages, or quarter pounds/cups. */
export function buyable(qty: number, unit: string): number {
  if (WHOLE_UNITS.has(unit)) return Math.max(1, Math.ceil(qty - 0.1)); // 1.05 kabocha → 1, not 2
  return Math.max(0.25, Math.ceil(qty * 4 - 1e-9) / 4);
}

type Need = { ingredient_id: number; unit: string; qty: number; people: Set<number>; recipes: Set<string> };

export async function buildList(env: Env, household_id: number, week: string | null): Promise<ShoppingList> {
  const dates = weekDates(week);
  const week_of = dates[0];
  const db = env.DB;

  const [members, avoids, ingredients, dinners, personal, picks, pantry, existing] = await db.batch([
    db.prepare('SELECT id FROM members WHERE household_id = ?').bind(household_id),
    db.prepare('SELECT a.member_id, a.tag FROM member_avoids a JOIN members m ON m.id = a.member_id WHERE m.household_id = ?').bind(household_id),
    db.prepare('SELECT id, tags FROM ingredients'),
    db.prepare(
      `SELECT p.date, p.cook_twice, (SELECT COUNT(*) FROM plan_days lo WHERE lo.leftover_of = p.id) AS leftovers, r.title, bi.ingredient_id, bi.qty, bi.unit
         FROM plan_days p JOIN remixes r ON r.id = p.remix_id
         JOIN brick_ingredients bi ON bi.brick_id IN (r.protein_id, r.veg_id, r.flavor_id, r.carb_id)
        WHERE p.household_id = ? AND p.kind = 'cook' AND p.date BETWEEN ? AND ?`,
    ).bind(household_id, dates[0], dates[6]),
    db.prepare(
      `SELECT pm.id, pm.member_id, pm.slot, pm.name, pm.usual, pm.days, pmi.ingredient_id, pmi.qty, pmi.unit
         FROM personal_meals pm JOIN members m ON m.id = pm.member_id
         JOIN personal_meal_ingredients pmi ON pmi.personal_meal_id = pm.id
        WHERE m.household_id = ? AND pm.shop = 1 AND pm.archived = 0`,
    ).bind(household_id),
    db.prepare(
      `SELECT pp.personal_meal_id, pm.member_id, pm.slot FROM personal_picks pp
         JOIN personal_meals pm ON pm.id = pp.personal_meal_id JOIN members m ON m.id = pm.member_id
        WHERE m.household_id = ? AND pp.week_of = ?`,
    ).bind(household_id, week_of),
    db.prepare('SELECT ingredient_id, status FROM pantry WHERE household_id = ?').bind(household_id),
    db.prepare(`SELECT ingredient_id, checked FROM shopping_items WHERE household_id = ? AND week_of = ? AND source = 'plan'`).bind(household_id, week_of),
  ]);

  const memberIds = (members.results as { id: number }[]).map((m) => m.id);
  const avoid = new Map<number, Set<string>>();
  for (const a of avoids.results as { member_id: number; tag: string }[]) {
    if (!avoid.has(a.member_id)) avoid.set(a.member_id, new Set());
    avoid.get(a.member_id)!.add(a.tag);
  }
  const tags = new Map((ingredients.results as { id: number; tags: string }[]).map((i) => [i.id, JSON.parse(i.tags || '[]') as string[]]));

  const needs = new Map<string, Need>();
  const add = (ingredient_id: number, unit: string, qty: number, people: number[], recipe: string) => {
    const key = `${ingredient_id}|${unit}`;
    const n = needs.get(key) ?? { ingredient_id, unit, qty: 0, people: new Set(), recipes: new Set() };
    n.qty += qty;
    people.forEach((p) => n.people.add(p));
    n.recipes.add(recipe);
    needs.set(key, n);
  };

  // Dinners: everyone eats, except people who avoid one of the ingredient's tags.
  // Big-batch nights also cover each of their leftover nights and any leftover lunches.
  const lunches = await lunchFactors(env, household_id, week_of);
  for (const d of dinners.results as { date: string; cook_twice: number; leftovers: number; title: string; ingredient_id: number; qty: number; unit: string }[]) {
    const t = tags.get(d.ingredient_id) ?? [];
    const eaters = memberIds.filter((m) => !t.some((tag) => avoid.get(m)?.has(tag)));
    const mult = 1 + d.leftovers + (d.cook_twice ? lunches.get(d.date)?.factor ?? 0 : 0);
    add(d.ingredient_id, d.unit, d.qty * mult, eaters.length ? eaters : memberIds, d.title);
  }

  // Personal meals: each pick covers 2 days of its slot; the usual covers the rest
  const picked = picks.results as { personal_meal_id: number; member_id: number; slot: string }[];
  const pickedIds = new Set(picked.map((p) => p.personal_meal_id));
  const picksIn = (member: number, slot: string) => picked.filter((p) => p.member_id === member && p.slot === slot).length;
  for (const r of personal.results as { id: number; member_id: number; slot: string; name: string; usual: number; days: string; ingredient_id: number; qty: number; unit: string }[]) {
    const days = daysIn(r.days);
    const servings = r.usual
      ? Math.max(0, days - 2 * picksIn(r.member_id, r.slot))
      : pickedIds.has(r.id) ? Math.min(2, days) : 0;
    if (servings > 0) add(r.ingredient_id, r.unit, r.qty * servings, [r.member_id], r.name);
  }

  // Pantry: skip what you have; low/out items go on the list even if no recipe needs them
  const pantryStatus = new Map((pantry.results as { ingredient_id: number; status: string }[]).map((p) => [p.ingredient_id, p.status]));
  for (const [key, n] of needs) if (pantryStatus.get(n.ingredient_id) === 'have') needs.delete(key);
  for (const [ingredient_id, status] of pantryStatus) {
    if (status !== 'have' && ![...needs.values()].some((n) => n.ingredient_id === ingredient_id)) {
      needs.set(`${ingredient_id}|pantry`, { ingredient_id, unit: '', qty: 0, people: new Set(), recipes: new Set([`Pantry: ${status}`]) });
    }
  }

  // Replace this week's plan rows, keeping anything already checked off
  const wasChecked = new Set((existing.results as { ingredient_id: number; checked: number }[]).filter((e) => e.checked).map((e) => e.ingredient_id));
  const writes = [db.prepare(`DELETE FROM shopping_items WHERE household_id = ? AND week_of = ? AND source = 'plan'`).bind(household_id, week_of)];
  for (const n of needs.values()) {
    writes.push(db.prepare(
      `INSERT INTO shopping_items (household_id, ingredient_id, qty, unit, store_id, reason, checked, week_of, people, recipes, source)
       SELECT ?, i.id, ?, ?, i.store_id, ?, ?, ?, ?, ?, 'plan' FROM ingredients i WHERE i.id = ?`,
    ).bind(
      household_id, n.unit ? buyable(n.qty, n.unit) : null, n.unit || null, [...n.recipes][0] ?? null,
      wasChecked.has(n.ingredient_id) ? 1 : 0, week_of,
      JSON.stringify([...n.people].sort()), JSON.stringify([...n.recipes]), n.ingredient_id,
    ));
  }
  await db.batch(writes);
  return readList(env, household_id, week_of);
}

type ItemRow = {
  id: number; name: string; store_id: number | null; ingredient_id: number | null; qty: number | null; unit: string | null; section: string | null;
  store: string | null; people: string; recipes: string; checked: number; source: 'plan' | 'extra';
};

export async function readList(env: Env, household_id: number, week: string | null): Promise<ShoppingList> {
  const week_of = weekDates(week)[0];
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.store_id, s.ingredient_id, COALESCE(i.name, s.free_text) AS name, s.qty, s.unit, i.aisle AS section, st.name AS store,
            s.people, s.recipes, s.checked, s.source
       FROM shopping_items s
       LEFT JOIN ingredients i ON i.id = s.ingredient_id
       LEFT JOIN stores st ON st.id = s.store_id
      WHERE s.household_id = ? AND s.week_of = ?
      ORDER BY s.source DESC, i.aisle, name`,
  ).bind(household_id, week_of).all<ItemRow>();
  const items: ShoppingItem[] = results.map((r) => ({
    ...r,
    section: r.source === 'extra' ? 'Extras' : r.section ?? 'Other',
    people: JSON.parse(r.people || '[]'),
    recipes: JSON.parse(r.recipes || '[]'),
    checked: !!r.checked,
  }));
  return { week_of, items };
}

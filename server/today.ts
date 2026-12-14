import { OFF_NIGHTS, isOffKind } from '../shared/types';
// One day, per person: breakfast, lunch and snack from their own meals, plus their
// share of dinner (by plate portion), totalled against their targets.
import type { Env } from './env';
import type { Macros, MealSlot, TodayData, TodayMeal, TodayPerson } from '../shared/types';
import { weekDates } from './week';

const FIXED: Record<string, number> = { lb: 453.6, oz: 28.35, g: 1 };
export type Ing = { name: string; nutrients: { kcal: number; protein: number; fiber: number } | null; unit_grams: Record<string, number> };
type Line = { ingredient_id: number; qty: number; unit: string };

const zero = (): Macros => ({ kcal: 0, protein: 0, fiber: 0 });
const round = (m: Macros): Macros => ({ kcal: Math.round(m.kcal), protein: Math.round(m.protein), fiber: Math.round(m.fiber) });

// Anything past these is a bad USDA match or a mistyped weight: don't count it, flag it
const MAX_PER_UNIT: Record<string, number> = { cup: 500, tbsp: 40, tsp: 15 };
/** Why a line can't be counted, or null if it's fine. */
export function problem(unit: string, ing: Ing | undefined, qty = 1): 'no data' | 'no weight' | 'check this food' | null {
  if (!ing?.nutrients) return 'no data';
  const grams = FIXED[unit] ?? ing.unit_grams[unit];
  if (!grams) return 'no weight';
  const n = ing.nutrients;
  if (n.kcal > 902 || n.protein > 100 || n.fiber > 100 || n.kcal < 0) return 'check this food';
  if (grams > (MAX_PER_UNIT[unit] ?? 5000) || qty * grams > 3000) return 'check this food'; // >3 kg of one food in one dinner
  return null;
}
export const gramsOf = (unit: string, ing: Ing) => FIXED[unit] ?? ing.unit_grams[unit];

/** Macros for some ingredient lines times a factor; names of anything we can't count yet. */
export function count(lines: Line[], factor: number, ings: Map<number, Ing>): { macros: Macros; missing: string[] } {
  const macros = zero(); const missing: string[] = [];
  for (const l of lines) {
    const ing = ings.get(l.ingredient_id);
    if (!ing) continue;
    const grams = FIXED[l.unit] ?? ing.unit_grams[l.unit];
    if (!ing.nutrients || !grams || problem(l.unit, ing, l.qty)) { if (!missing.includes(ing.name)) missing.push(ing.name); continue; }
    const g = l.qty * grams * factor;
    macros.kcal += (g / 100) * ing.nutrients.kcal;
    macros.protein += (g / 100) * ing.nutrients.protein;
    macros.fiber += (g / 100) * ing.nutrients.fiber;
  }
  return { macros, missing };
}

/** Which of a slot's eligible days each pick covers: the usual first, picks take two days each at the end. */
export function mealForDay(usualId: number | null, pickIds: number[], eligible: number[], day: number): number | null {
  const pos = eligible.indexOf(day);
  if (pos < 0) return null;
  const fromEnd = eligible.length - pos - 1;           // 0 = last eligible day
  const pickIndex = pickIds.length - 1 - Math.floor(fromEnd / 2);
  if (fromEnd < pickIds.length * 2 && pickIndex >= 0) return pickIds[pickIndex];
  return usualId;
}
export const eligibleDays = (days: string) => (days === 'weekdays' ? [1, 2, 3, 4, 5] : days === 'weekends' ? [0, 6] : [0, 1, 2, 3, 4, 5, 6]);

export async function today(env: Env, hid: number, date: string): Promise<TodayData> {
  const dates = weekDates(date);
  const day = dates.indexOf(date);
  const db = env.DB;
  const [members, ingRows, pms, pmi, picks, plan, plates, remixLines, lunches, logs] = await db.batch([
    db.prepare('SELECT id, kind, track_numbers, show_calories, target_protein_g, target_fiber_g, target_kcal FROM members WHERE household_id = ? ORDER BY id').bind(hid),
    db.prepare('SELECT id, name, nutrients, unit_grams FROM ingredients'),
    db.prepare(`SELECT pm.id, pm.member_id, pm.slot, pm.name, pm.note, pm.usual, pm.days, pm.shop, pm.archived FROM personal_meals pm
                JOIN members m ON m.id = pm.member_id WHERE m.household_id = ?`).bind(hid),
    db.prepare(`SELECT pmi.personal_meal_id, pmi.ingredient_id, pmi.qty, pmi.unit FROM personal_meal_ingredients pmi
                JOIN personal_meals pm ON pm.id = pmi.personal_meal_id JOIN members m ON m.id = pm.member_id WHERE m.household_id = ?`).bind(hid),
    db.prepare(`SELECT pp.personal_meal_id FROM personal_picks pp JOIN members m ON m.id = pp.member_id
                WHERE m.household_id = ? AND pp.week_of = ? ORDER BY pp.personal_meal_id`).bind(hid, dates[0]),
    db.prepare(`SELECT p.id, p.date, p.kind, p.cook_twice, p.remix_id, p.leftover_of, p.off_kind, r.title FROM plan_days p
                LEFT JOIN remixes r ON r.id = p.remix_id WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT pl.plan_day_id, pl.member_id, pl.portion, pl.note FROM plates pl JOIN plan_days p ON p.id = pl.plan_day_id
                WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT r.id AS remix_id, bi.ingredient_id, bi.qty, bi.unit FROM remixes r
                JOIN brick_ingredients bi ON bi.brick_id IN (r.protein_id, r.veg_id, r.flavor_id, r.carb_id)
                WHERE r.id IN (SELECT remix_id FROM plan_days WHERE household_id = ? AND date BETWEEN ? AND ?)`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT l.member_id, l.item FROM school_lunch l JOIN members m ON m.id = l.member_id WHERE m.household_id = ? AND l.date = ?`).bind(hid, date),
    db.prepare(`SELECT d.id, d.member_id, d.slot, d.action, d.personal_meal_id, d.leftover_of, d.ingredient_id, d.qty, d.unit, d.note
                  FROM day_log d JOIN members m ON m.id = d.member_id WHERE m.household_id = ? AND d.date = ? ORDER BY d.id`).bind(hid, date),
  ]);
  const schoolItem = new Map((lunches.results as { member_id: number; item: string }[]).map((l) => [l.member_id, l.item]));

  const ings = new Map((ingRows.results as { id: number; name: string; nutrients: string | null; unit_grams: string }[])
    .map((r) => [r.id, { name: r.name, nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams: JSON.parse(r.unit_grams || '{}') }]));
  type PM = { id: number; member_id: number; slot: 'breakfast' | 'lunch' | 'snack'; name: string; note: string | null; usual: number; days: string; shop: number; archived: number };
  const personal = pms.results as PM[];
  const linesOf = (id: number) => (pmi.results as (Line & { personal_meal_id: number })[]).filter((l) => l.personal_meal_id === id);
  const picked = new Set((picks.results as { personal_meal_id: number }[]).map((p) => p.personal_meal_id));
  type Day = { id: number; date: string; kind: string; cook_twice: number; remix_id: number | null; leftover_of: number | null; off_kind: string | null; title: string | null };
  const days = plan.results as Day[];
  const plateRows = plates.results as { plan_day_id: number; member_id: number; portion: number; note: string | null }[];
  const remixOf = (id: number) => (remixLines.results as (Line & { remix_id: number })[]).filter((l) => l.remix_id === id);

  /** A person's share of one planned dinner (cook or leftover night). */
  const dinnerShare = (d: Day, memberId: number, kind: string) => {
    const cookDay = d.kind === 'leftover' ? days.find((x) => x.id === d.leftover_of) ?? d : d;
    const ps = plateRows.filter((p) => p.plan_day_id === cookDay.id);
    const portionOf = (id: number, k: string) => ps.find((p) => p.member_id === id)?.portion ?? (k === 'child' ? 0.6 : 1);
    const all = (members.results as { id: number; kind: string }[]);
    const total = all.reduce((s, m) => s + portionOf(m.id, m.kind), 0) || 1;
    const share = portionOf(memberId, kind) / total;
    return { ...count(d.remix_id ? remixOf(d.remix_id) : [], share, ings), note: ps.find((p) => p.member_id === memberId)?.note ?? null };
  };

  /** One of a person's own meals as a row on their day: counted from its ingredients, or leftovers / school lunch. */
  const personalRow = (meal: PM, slot: MealSlot, m: { id: number; kind: string }, how: { kind: TodayMeal['kind']; log_id: number | null; note?: string }): TodayMeal => {
    const base = { slot, kind: how.kind, log_id: how.log_id };
    const lines = linesOf(meal.id);
    if (lines.length) {
      const c = count(lines, 1, ings);
      return { ...base, name: meal.name, note: how.note ?? meal.note, counted: true, macros: c.macros, missing: c.missing };
    }
    if (/leftover/i.test(meal.name)) {
      // From the most recent big-batch dinner before today
      const src = days.filter((d) => d.cook_twice && d.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (src) {
        const c = dinnerShare(src, m.id, m.kind);
        return { ...base, name: `Leftovers: ${src.title}`, note: how.note ?? null, counted: true, macros: c.macros, missing: c.missing };
      }
      return { ...base, name: meal.name, note: 'No leftovers yet this week', counted: false, macros: zero(), missing: [] };
    }
    if (slot === 'lunch' && schoolItem.has(m.id)) {
      return { ...base, name: `School lunch: ${schoolItem.get(m.id)}`, note: 'From the school menu', counted: false, macros: zero(), missing: [] };
    }
    return { ...base, name: meal.name, note: how.note ?? 'Not counted', counted: false, macros: zero(), missing: [] };
  };

  type Log = { id: number; member_id: number; slot: MealSlot; action: 'swap' | 'skip' | 'extra'; personal_meal_id: number | null; leftover_of: number | null; ingredient_id: number | null; qty: number | null; unit: string | null; note: string | null };
  const SLOT_NAME: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', snack: 'Snack', dinner: 'Dinner' };
  /** Turn a logged swap or extra into a meal row, counting it from USDA data where we can. */
  const memberOf = (id: number) => (members.results as { id: number; kind: string }[]).find((x) => x.id === id) ?? { id, kind: 'adult' };
  const logged = (l: Log): TodayMeal => {
    const base = { slot: l.slot, kind: l.action as TodayMeal['kind'], log_id: l.id };
    if (l.leftover_of) {
      const src = days.find((d) => d.id === l.leftover_of);
      if (src) {
        const c = dinnerShare(src, l.member_id, memberOf(l.member_id).kind);
        return { ...base, name: `Leftovers: ${src.title}`, note: `From ${new Date(src.date + 'T12:00').toLocaleDateString('en-US', { weekday: 'long' })}'s dinner`, counted: true, macros: c.macros, missing: c.missing };
      }
    }
    if (l.personal_meal_id) {
      const pm = personal.find((p) => p.id === l.personal_meal_id);
      if (pm) return personalRow(pm, l.slot, memberOf(l.member_id), { kind: base.kind, log_id: l.id, note: l.action === 'swap' ? 'Changed for this day' : 'Added' });
    }
    if (l.ingredient_id && l.qty && l.unit) {
      const c = count([{ ingredient_id: l.ingredient_id, qty: l.qty, unit: l.unit }], 1, ings);
      const name = ings.get(l.ingredient_id)?.name ?? 'Food';
      return { ...base, name: `${name}, ${l.qty} ${l.unit === 'each' ? '' : l.unit}`.trim(), note: l.action === 'swap' ? 'Changed for this day' : 'Added', counted: true, macros: c.macros, missing: c.missing };
    }
    return { ...base, name: l.note ?? 'Something else', note: 'Not counted (no ingredient picked)', counted: false, macros: zero(), missing: [] };
  };

  const people: TodayPerson[] = (members.results as {
    id: number; kind: string; track_numbers: number; show_calories: number;
    target_protein_g: number | null; target_fiber_g: number | null; target_kcal: number | null;
  }[]).map((m) => {
    const meals: TodayMeal[] = [];
    for (const slot of ['breakfast', 'lunch', 'snack'] as const) {
      const inSlot = personal.filter((p) => p.member_id === m.id && p.slot === slot && !p.archived);
      const usual = inSlot.find((p) => p.usual);
      if (!usual) continue;
      const pickIds = inSlot.filter((p) => !p.usual && picked.has(p.id)).map((p) => p.id);
      const id = mealForDay(usual.id, pickIds, eligibleDays(usual.days), day);
      const meal = inSlot.find((p) => p.id === id);
      if (!meal) continue;
      meals.push(personalRow(meal, slot, m, { kind: 'planned', log_id: null }));
    }
    const tonight = days.find((d) => d.date === date);
    if (tonight && tonight.remix_id && (tonight.kind === 'cook' || tonight.kind === 'leftover')) {
      const c = dinnerShare(tonight, m.id, m.kind);
      meals.push({ slot: 'dinner', name: tonight.kind === 'leftover' ? `Leftovers: ${tonight.title}` : tonight.title ?? 'Dinner', note: c.note, counted: true, macros: c.macros, missing: c.missing, kind: 'planned', log_id: null });
    }
    else if (tonight && (tonight.kind === 'free' || tonight.kind === 'out')) {
      const off = OFF_NIGHTS[isOffKind(tonight.off_kind) ? tonight.off_kind : 'fend'];
      meals.push({ slot: 'dinner', name: `${off.emoji} ${off.label}`, note: off.note, counted: false, macros: zero(), missing: [], kind: 'planned', log_id: null });
    }
    // What was logged: swaps and skips replace the planned meal, extras add to the day
    for (const l of (logs.results as Log[]).filter((x) => x.member_id === m.id)) {
      const at = meals.findIndex((x) => x.slot === l.slot && x.kind !== 'extra');
      if (l.action === 'skip') {
        const was = at >= 0 ? meals[at].name : SLOT_NAME[l.slot];
        const skipped: TodayMeal = { slot: l.slot, name: was, note: 'Skipped', counted: false, macros: zero(), missing: [], kind: 'skip', log_id: l.id };
        if (at >= 0) meals[at] = skipped; else meals.push(skipped);
        continue;
      }
      const eaten = logged(l);
      if (l.action === 'swap' && at >= 0) meals[at] = eaten; else meals.push(eaten);
    }
    const ORDER: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
    meals.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot)); // stable: extras stay after their slot's meal
    const totals = zero();
    for (const x of meals) { totals.kcal += x.macros.kcal; totals.protein += x.macros.protein; totals.fiber += x.macros.fiber; }
    return {
      member_id: m.id, track_numbers: !!m.track_numbers, show_calories: !!m.show_calories,
      targets: { protein: m.target_protein_g, fiber: m.target_fiber_g, kcal: m.target_kcal },
      meals: meals.map((x) => ({ ...x, macros: round(x.macros) })), totals: round(totals),
    };
  });
  const missing = new Set(people.flatMap((p) => p.meals.flatMap((x) => x.missing)));
  return { date, people, missing_data: missing.size };
}

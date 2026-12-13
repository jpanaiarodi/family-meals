// One day, per person: breakfast, lunch and snack from their own meals, plus their
// share of dinner (by plate portion), totalled against their targets.
import type { Env } from './env';
import type { Macros, TodayData, TodayMeal, TodayPerson } from '../shared/types';
import { weekDates } from './week';

const FIXED: Record<string, number> = { lb: 453.6, oz: 28.35, g: 1 };
type Ing = { name: string; nutrients: { kcal: number; protein: number; fiber: number } | null; unit_grams: Record<string, number> };
type Line = { ingredient_id: number; qty: number; unit: string };

const zero = (): Macros => ({ kcal: 0, protein: 0, fiber: 0 });
const round = (m: Macros): Macros => ({ kcal: Math.round(m.kcal), protein: Math.round(m.protein), fiber: Math.round(m.fiber) });

/** Macros for some ingredient lines times a factor; names of anything we can't count yet. */
function count(lines: Line[], factor: number, ings: Map<number, Ing>): { macros: Macros; missing: string[] } {
  const macros = zero(); const missing: string[] = [];
  for (const l of lines) {
    const ing = ings.get(l.ingredient_id);
    if (!ing) continue;
    const grams = FIXED[l.unit] ?? ing.unit_grams[l.unit];
    if (!ing.nutrients || !grams) { if (!missing.includes(ing.name)) missing.push(ing.name); continue; }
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
const eligibleDays = (days: string) => (days === 'weekdays' ? [1, 2, 3, 4, 5] : days === 'weekends' ? [0, 6] : [0, 1, 2, 3, 4, 5, 6]);

export async function today(env: Env, hid: number, date: string): Promise<TodayData> {
  const dates = weekDates(date);
  const day = dates.indexOf(date);
  const db = env.DB;
  const [members, ingRows, pms, pmi, picks, plan, plates, remixLines] = await db.batch([
    db.prepare('SELECT id, kind, track_numbers, show_calories, target_protein_g, target_fiber_g, target_kcal FROM members WHERE household_id = ? ORDER BY id').bind(hid),
    db.prepare('SELECT id, name, nutrients, unit_grams FROM ingredients'),
    db.prepare(`SELECT pm.id, pm.member_id, pm.slot, pm.name, pm.note, pm.usual, pm.days, pm.shop FROM personal_meals pm
                JOIN members m ON m.id = pm.member_id WHERE m.household_id = ?`).bind(hid),
    db.prepare(`SELECT pmi.personal_meal_id, pmi.ingredient_id, pmi.qty, pmi.unit FROM personal_meal_ingredients pmi
                JOIN personal_meals pm ON pm.id = pmi.personal_meal_id JOIN members m ON m.id = pm.member_id WHERE m.household_id = ?`).bind(hid),
    db.prepare(`SELECT pp.personal_meal_id FROM personal_picks pp JOIN members m ON m.id = pp.member_id
                WHERE m.household_id = ? AND pp.week_of = ? ORDER BY pp.personal_meal_id`).bind(hid, dates[0]),
    db.prepare(`SELECT p.id, p.date, p.kind, p.cook_twice, p.remix_id, p.leftover_of, r.title FROM plan_days p
                LEFT JOIN remixes r ON r.id = p.remix_id WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT pl.plan_day_id, pl.member_id, pl.portion, pl.note FROM plates pl JOIN plan_days p ON p.id = pl.plan_day_id
                WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT r.id AS remix_id, bi.ingredient_id, bi.qty, bi.unit FROM remixes r
                JOIN brick_ingredients bi ON bi.brick_id IN (r.protein_id, r.veg_id, r.flavor_id, r.carb_id)
                WHERE r.id IN (SELECT remix_id FROM plan_days WHERE household_id = ? AND date BETWEEN ? AND ?)`).bind(hid, dates[0], dates[6]),
  ]);

  const ings = new Map((ingRows.results as { id: number; name: string; nutrients: string | null; unit_grams: string }[])
    .map((r) => [r.id, { name: r.name, nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams: JSON.parse(r.unit_grams || '{}') }]));
  type PM = { id: number; member_id: number; slot: 'breakfast' | 'lunch' | 'snack'; name: string; note: string | null; usual: number; days: string; shop: number };
  const personal = pms.results as PM[];
  const linesOf = (id: number) => (pmi.results as (Line & { personal_meal_id: number })[]).filter((l) => l.personal_meal_id === id);
  const picked = new Set((picks.results as { personal_meal_id: number }[]).map((p) => p.personal_meal_id));
  type Day = { id: number; date: string; kind: string; cook_twice: number; remix_id: number | null; leftover_of: number | null; title: string | null };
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

  const people: TodayPerson[] = (members.results as {
    id: number; kind: string; track_numbers: number; show_calories: number;
    target_protein_g: number | null; target_fiber_g: number | null; target_kcal: number | null;
  }[]).map((m) => {
    const meals: TodayMeal[] = [];
    for (const slot of ['breakfast', 'lunch', 'snack'] as const) {
      const inSlot = personal.filter((p) => p.member_id === m.id && p.slot === slot);
      const usual = inSlot.find((p) => p.usual);
      if (!usual) continue;
      const pickIds = inSlot.filter((p) => !p.usual && picked.has(p.id)).map((p) => p.id);
      const id = mealForDay(usual.id, pickIds, eligibleDays(usual.days), day);
      const meal = inSlot.find((p) => p.id === id);
      if (!meal) continue;
      const lines = linesOf(meal.id);
      if (lines.length) {
        const c = count(lines, 1, ings);
        meals.push({ slot, name: meal.name, note: meal.note, counted: true, macros: c.macros, missing: c.missing });
      } else if (/leftover/i.test(meal.name)) {
        // Lunch from the most recent cook-twice dinner before today
        const src = days.filter((d) => d.cook_twice && d.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
        if (src) {
          const c = dinnerShare(src, m.id, m.kind);
          meals.push({ slot, name: `Leftovers: ${src.title}`, note: null, counted: true, macros: c.macros, missing: c.missing });
        } else meals.push({ slot, name: meal.name, note: 'No leftovers yet this week', counted: false, macros: zero(), missing: [] });
      } else {
        meals.push({ slot, name: meal.name, note: 'Not counted', counted: false, macros: zero(), missing: [] });
      }
    }
    const tonight = days.find((d) => d.date === date);
    if (tonight && tonight.remix_id && (tonight.kind === 'cook' || tonight.kind === 'leftover')) {
      const c = dinnerShare(tonight, m.id, m.kind);
      meals.push({ slot: 'dinner', name: tonight.kind === 'leftover' ? `Leftovers: ${tonight.title}` : tonight.title ?? 'Dinner', note: c.note, counted: true, macros: c.macros, missing: c.missing });
    }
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

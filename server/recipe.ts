// Builds the recipe for a planned dinner: the meal's method with each swap's
// step slotted in, ingredients scaled for cook-twice nights, and callouts for
// each person at the moment they matter.
import { DINNER_LINES } from './dinner-lines';
import type { Env } from './env';
import type { BrickKind, Callout, EditableStep, Rating, Recipe, RecipeStep } from '../shared/types';
import { lunchFactors } from './leftovers';
import { count, gramsOf, problem } from './today';

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];
// Words in a step that mean an avoided food is involved, beyond ingredient tags
const TAG_WORDS: Record<string, RegExp> = {
  dairy: /\b(cheese|parmesan|yogurt|crema|milk|butter|sour cream)\b/i,
  corn: /\b(corn|cornstarch|polenta)\b/i,
};

export class RecipeError extends Error {}

/** Each person's plate tonight: their note, and their share of one dinner's nutrition (by plate portion). */
function plateMacros(
  people: { id: number; kind: string; track_numbers: number }[],
  plates: { member_id: number; note: string | null; portion: number }[],
  rows: { ingredient_id: number; name: string; nutrients: string | null; unit_grams: string; qty: number; unit: string }[],
) {
  const ings = new Map(rows.map((r) => [r.ingredient_id, { name: r.name, nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams: JSON.parse(r.unit_grams || '{}') }]));
  const lines = rows.map((r) => ({ ingredient_id: r.ingredient_id, qty: r.qty, unit: r.unit }));
  const portion = (p: { id: number; kind: string }) => plates.find((x) => x.member_id === p.id)?.portion ?? (p.kind === 'child' ? 0.6 : 1);
  const total = people.reduce((s, p) => s + portion(p), 0) || 1;
  return people.filter((p) => plates.some((x) => x.member_id === p.id)).map((p) => {
    const c = count(lines, portion(p) / total, ings);
    return {
      member_id: p.id, note: plates.find((x) => x.member_id === p.id)?.note ?? '',
      macros: p.track_numbers ? { kcal: Math.round(c.macros.kcal), protein: Math.round(c.macros.protein), fiber: Math.round(c.macros.fiber) } : null,
      missing: c.missing.length,
    };
  });
}

/** Each ingredient's share of one night's dinner, so odd numbers can be traced to a food. */
function nutritionLines(rows: { ingredient_id: number; name: string; nutrients: string | null; unit_grams: string; qty: number; unit: string }[]) {
  return rows.map((r) => {
    const ing = { name: r.name, nutrients: r.nutrients ? JSON.parse(r.nutrients) : null, unit_grams: JSON.parse(r.unit_grams || '{}') };
    const why = problem(r.unit, ing, r.qty);
    const g = gramsOf(r.unit, ing);
    const grams = g ? Math.round(r.qty * g) : null;
    return {
      ingredient_id: r.ingredient_id, name: r.name, qty: r.qty, unit: r.unit, grams,
      kcal: !why && grams ? Math.round((grams / 100) * ing.nutrients.kcal) : null,
      protein: !why && grams ? Math.round((grams / 100) * ing.nutrients.protein) : null,
      problem: why,
    };
  });
}

/** "Makes enough for tonight, 2 leftover nights and 4 lunches (Jaime)" */
function batchNote(leftovers: number, lunch?: { lunches: number; who: string[] }) {
  const parts = [
    leftovers === 1 ? 'a leftover night' : leftovers > 1 ? `${leftovers} leftover nights` : '',
    lunch && lunch.lunches ? `${lunch.lunches} lunch${lunch.lunches > 1 ? 'es' : ''} (${lunch.who.join(', ')})` : '',
  ].filter(Boolean);
  return parts.length ? `Makes enough for tonight${parts.length > 1 ? ', ' : ' and '}${parts.join(' and ')}` : null;
}

export async function buildRecipe(env: Env, hid: number, date: string): Promise<Recipe> {
  const db = env.DB;
  const day = await db.prepare(
    `SELECT p.id, p.kind, p.cook_twice, (SELECT COUNT(*) FROM plan_days lo WHERE lo.leftover_of = p.id) AS leftovers, r.id AS remix_id, r.source_url, c.source_url AS meal_source_url, r.title, r.steps, r.core_meal_id,
            r.protein_id, r.veg_id, r.flavor_id, r.carb_id, c.name AS core_meal, c.minutes
       FROM plan_days p JOIN remixes r ON r.id = p.remix_id JOIN core_meals c ON c.id = r.core_meal_id
      WHERE p.household_id = ? AND p.date = ?`,
  ).bind(hid, date).first<{
    id: number; kind: string; cook_twice: number; leftovers: number; remix_id: number; source_url: string | null; meal_source_url: string | null; title: string | null; steps: string | null; core_meal_id: number;
    protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null; core_meal: string; minutes: number | null;
  }>();
  if (!day) throw new RecipeError('No dinner planned that night');
  if (day.kind !== 'cook') throw new RecipeError('Leftover night: just reheat');

  const brickIds = KINDS.map((k) => day[`${k}_id` as const]).filter((x): x is number => x != null);
  const ph = brickIds.map(() => '?').join(',') || 'NULL';
  const [method, bsteps, ings, plates, members, avoids, ratings] = await db.batch([
    db.prepare('SELECT seq, brick_kind, title, text, timer_min FROM core_meal_steps WHERE core_meal_id = ? ORDER BY seq').bind(day.core_meal_id),
    db.prepare(`SELECT s.brick_id, b.kind, s.core_meal_id, s.title, s.text, s.timer_min FROM brick_steps s JOIN bricks b ON b.id = s.brick_id
                WHERE s.brick_id IN (${ph}) AND s.core_meal_id IN (0, ?)`).bind(...brickIds, day.core_meal_id),
    db.prepare(`SELECT x.brick_id, x.side, x.ingredient_id, i.name, i.tags, i.nutrients, i.unit_grams, x.qty, x.unit FROM (${DINNER_LINES}) x JOIN ingredients i ON i.id = x.ingredient_id
                WHERE x.remix_id = ? ORDER BY i.aisle, i.name`).bind(day.remix_id),
    db.prepare('SELECT member_id, note, portion FROM plates WHERE plan_day_id = ?').bind(day.id),
    db.prepare('SELECT id, name, kind, track_numbers FROM members WHERE household_id = ? ORDER BY id').bind(hid),
    db.prepare('SELECT a.member_id, a.tag, a.swap_note FROM member_avoids a JOIN members m ON m.id = a.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT member_id, thumbs, ate_it FROM ratings WHERE remix_id = ? AND date = ?').bind(day.remix_id, date),
  ]);

  const people = members.results as { id: number; name: string; kind: 'adult' | 'child'; track_numbers: number }[];
  const avoid = avoids.results as { member_id: number; tag: string; swap_note: string | null }[];
  const plateNote = new Map((plates.results as { member_id: number; note: string | null }[]).map((p) => [p.member_id, p.note ?? '']));
  const ingRows = ings.results as { brick_id: number; side: number; ingredient_id: number; name: string; tags: string; nutrients: string | null; unit_grams: string; qty: number; unit: string }[];
  const tagsByBrick = new Map<number, Set<string>>();
  for (const r of ingRows) for (const t of JSON.parse(r.tags || '[]') as string[]) {
    if (!tagsByBrick.has(r.brick_id)) tagsByBrick.set(r.brick_id, new Set());
    tagsByBrick.get(r.brick_id)!.add(t);
  }
  const swapText = (a: { tag: string; swap_note: string | null }) => (a.swap_note ? `${a.swap_note} instead of ${a.tag}` : `skip the ${a.tag}`);

  // Ingredients, doubled on cook-twice nights, with a note for anyone who avoids one
  const lunch = (await lunchFactors(env, hid, date)).get(date); // big-batch lunches, and any meals picked as this dinner's leftovers
  const mult = 1 + day.leftovers + (lunch?.factor ?? 0);
  const ingredients = ingRows.map((r) => {
    const tags: string[] = JSON.parse(r.tags || '[]');
    const notes = avoid.filter((a) => tags.includes(a.tag)).map((a) => `${people.find((p) => p.id === a.member_id)?.name}: ${swapText(a)}`);
    return { name: r.name, qty: Math.round(r.qty * mult * 100) / 100, unit: r.unit, note: notes.join('; ') || null, side: !!r.side };
  });

  // Steps: your own version if you saved one, otherwise built from the method
  type Draft = EditableStep & { brick_id: number | null; kind: BrickKind | null };
  let drafts: Draft[];
  const custom = !!day.steps;
  if (custom) {
    drafts = (JSON.parse(day.steps!) as EditableStep[]).map((s) => ({ ...s, brick_id: null, kind: null }));
  } else {
    const steps = bsteps.results as { brick_id: number; kind: BrickKind; core_meal_id: number; title: string; text: string; timer_min: number | null }[];
    const stepFor = (kind: BrickKind) => {
      const id = day[`${kind}_id` as const];
      if (id == null) return null;
      return steps.find((s) => s.brick_id === id && s.core_meal_id === day.core_meal_id) ?? steps.find((s) => s.brick_id === id && s.core_meal_id === 0) ?? null;
    };
    drafts = [];
    for (const m of method.results as { brick_kind: BrickKind | null; title: string | null; text: string | null; timer_min: number | null }[]) {
      if (m.brick_kind) {
        const s = stepFor(m.brick_kind);
        if (s) drafts.push({ title: s.title, text: s.text, timer_min: s.timer_min, brick_id: s.brick_id, kind: m.brick_kind });
      } else {
        drafts.push({ title: m.title ?? '', text: m.text ?? '', timer_min: m.timer_min, brick_id: null, kind: null });
      }
    }
  }

  const steps: RecipeStep[] = drafts.map((d) => ({ title: d.title, text: d.text, timer_min: d.timer_min, callouts: [] }));
  const call = (i: number, c: Callout) => {
    if (i >= 0 && i < steps.length && !steps[i].callouts.some((x) => x.member_id === c.member_id && x.text === c.text)) steps[i].callouts.push(c);
  };

  // Avoided foods: when a step uses one, by tag or by name
  drafts.forEach((d, i) => {
    for (const a of avoid) {
      const byTag = d.brick_id != null && tagsByBrick.get(d.brick_id)?.has(a.tag);
      const byWord = TAG_WORDS[a.tag]?.test(`${d.title} ${d.text}`);
      if (byTag || byWord) call(i, { member_id: a.member_id, text: swapText(a)[0].toUpperCase() + swapText(a).slice(1) });
    }
  });

  // Kids: a plain portion is set aside before seasoning; a safe-food version is made alongside
  const proteinName = brickIds.length ? (await db.prepare('SELECT name FROM bricks WHERE id = ?').bind(day.protein_id).first<{ name: string }>())?.name : undefined;
  for (const kid of people.filter((p) => p.kind === 'child')) {
    const note = plateNote.get(kid.id) ?? '';
    if (/^plain/i.test(note)) {
      const at = drafts.findIndex((d) => d.kind === 'flavor');
      const fallbackAt = drafts.findIndex((d) => d.kind === 'protein');
      call(at >= 0 ? at : fallbackAt, { member_id: kid.id, text: `Set aside ${kid.name}'s plain ${proteinName?.toLowerCase() ?? 'portion'} before seasoning` });
    } else if (note) {
      call(0, { member_id: kid.id, text: `${kid.name} gets ${note.split(' + one bite')[0].toLowerCase()}: make it alongside` });
    }
  }

  // Last step: everyone's plate
  for (const p of people) { const n = plateNote.get(p.id); if (n) call(steps.length - 1, { member_id: p.id, text: n }); }

  return {
    date, remix_id: day.remix_id, title: day.title ?? day.core_meal, core_meal: day.core_meal, minutes: day.minutes,
    cook_twice: !!day.cook_twice, custom, ingredients, steps, source_url: day.source_url, meal_source_url: day.meal_source_url,
    plates: plateMacros(people, plates.results as { member_id: number; note: string | null; portion: number }[], ingRows),
    nutrition_lines: nutritionLines(ingRows),
    batch_note: batchNote(day.leftovers, lunch),
    ratings: (ratings.results as { member_id: number; thumbs: number | null; ate_it: number | null }[])
      .map((r) => ({ member_id: r.member_id, thumbs: (r.thumbs as Rating['thumbs']) ?? null, ate_it: !!r.ate_it })),
  };
}

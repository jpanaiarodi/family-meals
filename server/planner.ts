// The week planner's rules, as plain functions with no database access,
// so they can be tested by running many weeks at once.
import type { BrickKind } from '../shared/types';

export interface PlanBrick { id: number; kind: BrickKind; name: string }
export interface PlanMeal {
  id: number; name: string; minutes: number | null;
  favorite: boolean; good_cook_twice: boolean; bricks: PlanBrick[];
  /** Named versions (Soups → Chili, Lentil soup); versions_only = plan nothing else */
  versions?: PlanVersion[]; versions_only?: boolean;
}
export interface PlanVersion { id: number; title: string; bricks: Partial<Record<BrickKind, PlanBrick>>; tags: string[] }
export interface PlannerSettings { weeknight_max_min: number }

export type DayKind = 'cook' | 'leftover' | 'free';
export interface LayoutDay { kind: DayKind; twice: boolean; leftoverOf: number | null }
export interface PickedDinner {
  meal: PlanMeal; bricks: Partial<Record<BrickKind, PlanBrick>>; title: string; combo: string;
  remixId?: number;    // a named version (or an existing remix) to reuse as is
  extraTags?: string[]; // tags of a version's own ingredients (dairy, corn…) for the plate notes
}

/** A named version as a picked dinner. */
export const fromVersion = (meal: PlanMeal, v: PlanVersion): PickedDinner =>
  ({ meal, bricks: v.bricks, title: v.title, combo: `v${v.id}`, remixId: v.id, extraTags: v.tags });
/** Plan this dinner from its named versions only? (also when it has no protein swap to build from) */
export const usesVersions = (m: PlanMeal) => !!m.versions?.length && (!!m.versions_only || !m.bricks.some((b) => b.kind === 'protein'));

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];
export const isWeeknight = (dayIndex: number) => dayIndex >= 1 && dayIndex <= 5; // Mon–Fri

/**
 * Which nights cook, which are leftovers, which are free (eating out / fend for yourself).
 * Cook-twice nights are Sunday and Thursday; their leftovers land on Tuesday and Friday.
 */
export function layoutWeek(cookNights: number, cookTwice: number): LayoutDay[] {
  const n = Math.min(7, Math.max(1, cookNights));
  const leftovers = Math.max(0, Math.min(cookTwice, 7 - n, 2));
  const twice = [0, 4].slice(0, leftovers);
  const leftoverAt = [2, 5].slice(0, leftovers);
  const days: LayoutDay[] = Array.from({ length: 7 }, () => ({ kind: 'free', twice: false, leftoverOf: null }));
  leftoverAt.forEach((d, i) => (days[d] = { kind: 'leftover', twice: false, leftoverOf: twice[i] }));
  // Cook-twice nights first, then fill the remaining nights in calendar order
  const open = [...twice, ...[0, 1, 3, 4, 6, 2, 5].filter((d) => !twice.includes(d) && !leftoverAt.includes(d))];
  open.slice(0, n).forEach((d) => (days[d] = { kind: 'cook', twice: twice.includes(d), leftoverOf: null }));
  return days;
}

const words = (s: string) =>
  new Set(s.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length >= 4).map((w) => w.replace(/e?s$/, '')));
/** "Burgers + sweet potato fries" clashes with school lunch "Cheeseburger"? Only on shared words. */
export const clashes = (a: string, b: string) => [...words(a)].some((w) => words(b).has(w));

const shortProtein = (p: string) =>
  ({ 'Ground turkey': 'turkey', 'Ground beef': 'beef', 'Plant-based crumble': 'plant-based', 'Whole chicken': 'roast chicken',
     'Chicken meatballs': 'chicken meatball', 'Chicken thighs': 'chicken', 'Chicken breast': 'chicken' } as Record<string, string>)[p] ?? p.toLowerCase();

// Dishes a picky eater recognizes, matched against the planned dinner's title
const DISHES: [RegExp, RegExp][] = [
  [/taco/i, /taco/i], [/quesadilla/i, /quesadilla/i], [/salmon/i, /salmon/i], [/egg/i, /egg/i],
  [/mac n cheese|pasta/i, /pasta/i], [/burger/i, /burger/i], [/sushi/i, /sushi/i], [/nugget|finger/i, /nugget|chicken finger/i],
];
const sameDish = (safeFood: string, title: string) => DISHES.some(([f, t]) => f.test(safeFood) && t.test(title));

export function titleFor(meal: PlanMeal, b: Partial<Record<BrickKind, PlanBrick>>): string {
  const flavor = b.flavor && b.flavor.name !== 'Classic burger' ? `${b.flavor.name} ` : '';
  const p = b.protein ? shortProtein(b.protein.name) : '';
  const veg = b.veg ? b.veg.name.toLowerCase() : '';
  const n = meal.name.toLowerCase();
  if (n.includes('taco')) return `${flavor}${p} tacos`;
  if (n.includes('sushi')) return `${flavor}${p} sushi bowls`;
  if (n.includes('burger')) return `${flavor}${p} burgers + ${b.carb?.name === 'Sweet potato fries' ? 'sweet potato fries' : veg}`;
  if (n.includes('breakfast')) return `Breakfast for dinner: eggs + ${veg}`;
  if (n.includes('bowl')) return `${flavor}${p} grain bowl`;
  if (n.includes('pasta')) return `${flavor}${p} pasta + ${veg}`;
  if (n.includes('quesadilla')) return `${flavor}${p} quesadillas`;
  if (n.includes('roast')) return `${flavor}roast chicken + ${veg}`;
  return `${flavor}${p} + ${veg}`;
}

export const comboKey = (mealId: number, b: Partial<Record<BrickKind, PlanBrick>>) =>
  [mealId, ...KINDS.map((k) => b[k]?.id ?? 0)].join('|');

export interface PickContext {
  dayIndex: number;
  twice: boolean;
  usedMealIds: Set<number>;     // already in this week
  usedVeg: Set<number>;         // veg bricks already in this week
  daysSince: (mealId: number) => number; // since last planned, 999 if never
  recentCombos: Set<string>;    // remixes planned inside the no-repeat window (named versions as "v<id>")
  schoolLunch: string | null;   // that day's school lunch, if any
  longUsed: boolean;            // a long favorite already landed on a weeknight this week
  useSoon?: Set<number>;        // bricks that use something in the pantry marked "use soon"
  preferred?: Map<number, Partial<Record<BrickKind, number>>>; // kept AI remixes not made yet, by meal
  settings: PlannerSettings;
  rand: () => number;
}

/** Choose a dinner for one night. Returns null if nothing fits. */
export function pickDinner(meals: PlanMeal[], c: PickContext): PickedDinner | null {
  const fits = (m: PlanMeal, strict: boolean) =>
    !c.usedMealIds.has(m.id) &&
    (m.bricks.some((b) => b.kind === 'protein') || !!m.versions?.length) &&
    (!isWeeknight(c.dayIndex) || m.minutes == null || m.minutes <= c.settings.weeknight_max_min || (m.favorite && !c.longUsed)) &&
    (!strict || !c.schoolLunch || !clashes(m.name, c.schoolLunch));
  let pool = meals.filter((m) => fits(m, true));
  if (!pool.length) pool = meals.filter((m) => fits(m, false));
  if (!pool.length) return null;

  const score = (m: PlanMeal) =>
    Math.min(c.daysSince(m.id), 60) + (c.twice && m.good_cook_twice ? 30 : 0) + (m.favorite ? 5 : 0) + c.rand() * 25 +
    (m.bricks.some((b) => c.useSoon?.has(b.id)) ? 40 : 0) + (c.preferred?.has(m.id) ? 45 : 0);
  const ranked = pool.map((m) => ({ m, s: score(m) })).sort((a, b) => b.s - a.s).map((x) => x.m);

  // Take the best-scoring meal that still has a remix not made recently
  let fallback: PickedDinner | null = null;
  for (const meal of ranked) {
    // Named versions: a versions-only dinner picks one; others try one about half the time
    if (meal.versions?.length && (usesVersions(meal) || c.rand() < 0.5)) {
      const fresh = meal.versions.filter((v) => !c.recentCombos.has(`v${v.id}`));
      if (fresh.length) return fromVersion(meal, fresh[Math.floor(c.rand() * fresh.length)]);
      fallback ??= fromVersion(meal, meal.versions[Math.floor(c.rand() * meal.versions.length)]);
      if (usesVersions(meal)) continue;
    }
    const want = c.preferred?.get(meal.id);
    if (want) {
      const bricks: Partial<Record<BrickKind, PlanBrick>> = {};
      for (const k of KINDS) { const b = meal.bricks.find((x) => x.id === want[k]); if (b) bricks[k] = b; }
      const combo = comboKey(meal.id, bricks);
      if (bricks.protein && !c.recentCombos.has(combo)) return { meal, bricks, title: titleFor(meal, bricks), combo };
    }
    for (let attempt = 0; attempt < 12; attempt++) {
      const bricks: Partial<Record<BrickKind, PlanBrick>> = {};
      for (const k of KINDS) {
        const options = meal.bricks.filter((b) => b.kind === k);
        if (!options.length) continue;
        const soon = options.filter((b) => c.useSoon?.has(b.id));
        const fresh = k === 'veg' ? options.filter((b) => !c.usedVeg.has(b.id)) : options;
        const from = soon.length && attempt < 6 ? soon : fresh.length ? fresh : options;
        bricks[k] = from[Math.floor(c.rand() * from.length)];
      }
      const combo = comboKey(meal.id, bricks);
      const pick = { meal, bricks, title: titleFor(meal, bricks), combo };
      fallback ??= pick;
      if (!c.recentCombos.has(combo)) return pick;
    }
  }
  const best = fallback;
  return best;
}

export interface PlateMember {
  id: number; name: string; kind: 'adult' | 'child'; goals: string[];
  avoids: { tag: string; swap_note: string | null }[]; safe_foods: string[]; fallbacks: string[];
}

/** One person's plate for a dinner: a portion and a short note. */
export function plateFor(m: PlateMember, d: PickedDinner, brickTags: Map<number, string[]>): { portion: number; note: string } {
  const tags = new Set([...Object.values(d.bricks).flatMap((b) => (b ? brickTags.get(b.id) ?? [] : [])), ...(d.extraTags ?? [])]);
  const veg = d.bricks.veg?.name.toLowerCase();
  if (m.kind === 'child') {
    const safe = m.safe_foods.find((f) => sameDish(f, d.title));
    const bite = m.goals.includes('Explorer') && veg ? ` + one bite of ${veg}` : '';
    if (safe) return { portion: 0.6, note: `${safe}${bite}` };
    const p = d.bricks.protein ? shortProtein(d.bricks.protein.name) : '';
    const fb = m.fallbacks.slice(0, 2).join(' or ').toLowerCase();
    if (!p) return { portion: 0.6, note: `A small bowl of ${d.title.toLowerCase()}${bite}${fb ? `; fallback: ${fb}` : ''}` };
    return { portion: 0.6, note: `Plain ${p}${d.bricks.carb ? ` + ${d.bricks.carb.name.toLowerCase()}` : ''}, sauce on the side${bite}${fb ? `; fallback: ${fb}` : ''}` };
  }
  const parts: string[] = [];
  let portion = 1;
  if (m.goals.includes('Build muscle')) { portion = 1.5; parts.push('bigger plate, extra protein'); }
  else if (m.goals.includes('Deficit')) {
    const carb = d.bricks.carb && d.bricks.carb.name !== 'Lettuce cups' ? `, lighter on ${d.bricks.carb.name.toLowerCase()}` : '';
    parts.push(`half-plate ${veg ?? 'veg'}${carb}`);
  }
  for (const a of m.avoids) if (tags.has(a.tag)) parts.push(a.swap_note ? `${a.swap_note} instead of ${a.tag}` : `skip the ${a.tag}`);
  const note = parts.join('; ');
  return { portion, note: note ? note[0].toUpperCase() + note.slice(1) : 'Regular plate' };
}

/** A seeded random number generator, so a plan can be reproduced in tests. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MARINATE = new Set(['Chicken thighs', 'Chicken breast', 'Tofu', 'Shrimp']);

/** Sunday prep: cook-doubles, chopping, marinating, and personal make-ahead meals. */
export function prepTasks(
  days: ({ index: number; date: string; twice: boolean; dinner: PickedDinner } | null)[],
  personal: { name: string; tags: string[]; note: string | null }[],
): { task: string; for_day: string | null }[] {
  const out: { task: string; for_day: string | null }[] = [];
  for (const d of days) {
    if (!d) continue;
    const { dinner } = d;
    if (d.twice) out.push({ task: `Cook a double batch: ${dinner.title}`, for_day: d.date });
    if (d.index === 0) continue; // Sunday's dinner is cooked fresh that day
    const p = dinner.bricks.protein?.name;
    if (p && MARINATE.has(p) && dinner.bricks.flavor) out.push({ task: `Marinate ${p.toLowerCase()} (${dinner.bricks.flavor.name.toLowerCase()}) for ${DAY[d.index]}`, for_day: d.date });
    if (dinner.bricks.veg) out.push({ task: `Prep ${dinner.bricks.veg.name.toLowerCase()} for ${DAY[d.index]}`, for_day: d.date });
  }
  for (const m of personal) {
    if (/kabocha/i.test(m.name)) out.push({ task: 'Roast and cube kabocha for the week\'s breakfasts', for_day: null });
    else if (m.tags.some((t) => /sunday/i.test(t)) || /prep day/i.test(m.note ?? '')) out.push({ task: `Make ahead: ${m.name}`, for_day: null });
  }
  const seen = new Set<string>();
  return out.filter((t) => (seen.has(t.task) ? false : (seen.add(t.task), true)));
}

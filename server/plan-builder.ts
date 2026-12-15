// Database glue for the week planner: loads what the rules need,
// writes the plan, plates and Sunday prep list, then refreshes shopping.
import type { Env } from './env';
import { isOffKind, type OffKind, type BrickKind } from '../shared/types';
import {
  layoutWeek, pickDinner, plateFor, prepTasks, comboKey, titleFor, fromVersion,
  type PickedDinner, type PlanBrick, type PlanMeal, type PlanVersion, type PlateMember,
} from './planner';
import { weekDates } from './week';
import { buildList } from './shopping';

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];
const dayMs = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / dayMs);

async function load(env: Env, hid: number, dates: string[]) {
  const db = env.DB;
  const [hh, meals, bricks, history, members, goals, avoids, safe, falls, tags, lunch, retired, kept, soon, personal, named, vtags] = await db.batch([
    db.prepare('SELECT dinners_per_week, off_night, cook_twice, weeknight_max_min, no_repeat_weeks FROM households WHERE id = ?').bind(hid),
    db.prepare('SELECT id, name, minutes, favorite, good_cook_twice FROM core_meals WHERE household_id = ? AND active = 1').bind(hid),
    db.prepare(`SELECT cmb.core_meal_id, b.id, b.kind, b.name FROM core_meal_bricks cmb JOIN bricks b ON b.id = cmb.brick_id
                JOIN core_meals c ON c.id = cmb.core_meal_id WHERE c.household_id = ?`).bind(hid),
    db.prepare(`SELECT p.date, r.id AS remix_id, r.named, r.core_meal_id, r.protein_id, r.veg_id, r.flavor_id, r.carb_id FROM plan_days p
                JOIN remixes r ON r.id = p.remix_id WHERE p.household_id = ? AND p.kind = 'cook' AND p.date < ?`).bind(hid, dates[0]),
    db.prepare('SELECT id, name, kind FROM members WHERE household_id = ? ORDER BY id').bind(hid),
    db.prepare('SELECT g.member_id, g.goal FROM member_goals g JOIN members m ON m.id = g.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT a.member_id, a.tag, a.swap_note FROM member_avoids a JOIN members m ON m.id = a.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT s.member_id, s.name FROM safe_foods s JOIN members m ON m.id = s.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT f.member_id, f.name FROM fallbacks f JOIN members m ON m.id = f.member_id WHERE m.household_id = ? ORDER BY f.rank').bind(hid),
    db.prepare('SELECT bi.brick_id, i.tags FROM brick_ingredients bi JOIN ingredients i ON i.id = bi.ingredient_id'),
    db.prepare(`SELECT l.date, l.item FROM school_lunch l JOIN members m ON m.id = l.member_id
                WHERE m.household_id = ? AND l.date BETWEEN ? AND ?`).bind(hid, dates[0], dates[6]),
    db.prepare(`SELECT r.core_meal_id, r.protein_id, r.veg_id, r.flavor_id, r.carb_id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
                WHERE c.household_id = ? AND r.status = 'retired'`).bind(hid),
    db.prepare(`SELECT r.core_meal_id, r.protein_id, r.veg_id, r.flavor_id, r.carb_id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
                WHERE c.household_id = ? AND r.source = 'ai' AND r.status = 'approved' AND r.last_made IS NULL
                  AND r.id NOT IN (SELECT remix_id FROM plan_days WHERE remix_id IS NOT NULL)`).bind(hid),
    db.prepare(`SELECT DISTINCT bi.brick_id FROM brick_ingredients bi JOIN pantry p ON p.ingredient_id = bi.ingredient_id
                WHERE p.household_id = ? AND p.use_soon = 1`).bind(hid),
    db.prepare(`SELECT pm.name, pm.tags, pm.note FROM personal_meals pm JOIN members m ON m.id = pm.member_id
                WHERE m.household_id = ? AND pm.archived = 0 AND (pm.usual = 1 OR pm.id IN (SELECT personal_meal_id FROM personal_picks WHERE week_of = ?))`).bind(hid, dates[0]),
    db.prepare(`SELECT r.id, r.core_meal_id, r.title, r.protein_id, r.veg_id, r.flavor_id, r.carb_id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id
                WHERE c.household_id = ? AND r.named = 1 AND r.status != 'retired'`).bind(hid),
    db.prepare(`SELECT ri.remix_id, ri.ingredient_id, ri.side, i.name, i.aisle, i.tags FROM remix_ingredients ri JOIN ingredients i ON i.id = ri.ingredient_id
                JOIN remixes r ON r.id = ri.remix_id JOIN core_meals c ON c.id = r.core_meal_id WHERE c.household_id = ? AND r.named = 1`).bind(hid),
  ]);

  const settings = hh.results[0] as { dinners_per_week: number; off_night: string; cook_twice: number; weeknight_max_min: number; no_repeat_weeks: number };
  const brickRows = bricks.results as (PlanBrick & { core_meal_id: number })[];
  type NamedRow = { id: number; core_meal_id: number; title: string; protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null };
  // A version's own ingredients: their tags (dairy, corn…) for plate notes, and its main protein and veg spotted by aisle
  type VLine = { remix_id: number; ingredient_id: number; side: number; name: string; aisle: string | null; tags: string };
  const vLines = vtags.results as VLine[];
  const vTags = new Map<number, string[]>();
  for (const t of vLines) vTags.set(t.remix_id, [...(vTags.get(t.remix_id) ?? []), ...JSON.parse(t.tags || '[]')]);
  const spot = (id: number, aisle: string, kind: BrickKind): PlanBrick | undefined => {
    const l = vLines.find((x) => x.remix_id === id && !x.side && x.aisle === aisle);
    return l ? { id: -l.ingredient_id, kind, name: l.name } : undefined;
  };
  const planMeals: PlanMeal[] = (meals.results as { id: number; name: string; minutes: number | null; favorite: number; good_cook_twice: number }[])
    .map((m) => {
      const own = brickRows.filter((b) => b.core_meal_id === m.id).map(({ id, kind, name }) => ({ id, kind, name }));
      const versions: PlanVersion[] = (named.results as NamedRow[]).filter((v) => v.core_meal_id === m.id).map((v) => {
        const vb: PlanVersion['bricks'] = {};
        for (const k of KINDS) { const b = own.find((x) => x.id === v[`${k}_id` as const]); if (b) vb[k] = b; }
        vb.protein ??= spot(v.id, 'Protein', 'protein');
        vb.veg ??= spot(v.id, 'Produce', 'veg');
        return { id: v.id, title: v.title, bricks: vb, tags: vTags.get(v.id) ?? [] };
      });
      return { ...m, favorite: !!m.favorite, good_cook_twice: !!m.good_cook_twice, bricks: own, versions };
    });

  const hist = history.results as { date: string; remix_id: number; named: number; core_meal_id: number; protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null }[];
  const last = new Map<number, string>();
  for (const h of hist) if (!last.has(h.core_meal_id) || last.get(h.core_meal_id)! < h.date) last.set(h.core_meal_id, h.date);
  const windowStart = new Date(Date.parse(dates[0]) - settings.no_repeat_weeks * 7 * dayMs).toISOString().slice(0, 10);
  const recentCombos = new Set(hist.filter((h) => h.date >= windowStart)
    .map((h) => (h.named ? `v${h.remix_id}` : [h.core_meal_id, h.protein_id ?? 0, h.veg_id ?? 0, h.flavor_id ?? 0, h.carb_id ?? 0].join('|'))));
  // Thumbs-down remixes count as "made recently" forever, so the planner steers around them
  for (const h of retired.results as typeof hist) recentCombos.add([h.core_meal_id, h.protein_id ?? 0, h.veg_id ?? 0, h.flavor_id ?? 0, h.carb_id ?? 0].join('|'));

  const byMember = <T extends { member_id: number }>(rows: unknown[], id: number) => (rows as T[]).filter((r) => r.member_id === id);
  const people: PlateMember[] = (members.results as { id: number; name: string; kind: 'adult' | 'child' }[]).map((m) => ({
    ...m,
    goals: byMember<{ member_id: number; goal: string }>(goals.results, m.id).map((g) => g.goal),
    avoids: byMember<{ member_id: number; tag: string; swap_note: string | null }>(avoids.results, m.id).map(({ tag, swap_note }) => ({ tag, swap_note })),
    safe_foods: byMember<{ member_id: number; name: string }>(safe.results, m.id).map((s) => s.name),
    fallbacks: byMember<{ member_id: number; name: string }>(falls.results, m.id).map((f) => f.name),
  }));

  const brickTags = new Map<number, string[]>();
  for (const t of tags.results as { brick_id: number; tags: string }[]) {
    brickTags.set(t.brick_id, [...(brickTags.get(t.brick_id) ?? []), ...JSON.parse(t.tags || '[]')]);
  }
  const lunches = new Map((lunch.results as { date: string; item: string }[]).map((l) => [l.date, l.item]));
  const personalMeals = (personal.results as { name: string; tags: string; note: string | null }[]).map((p) => ({ ...p, tags: JSON.parse(p.tags || '[]') as string[] }));
  const useSoon = new Set((soon.results as { brick_id: number }[]).map((r) => r.brick_id));
  const preferred = new Map<number, Partial<Record<BrickKind, number>>>();
  for (const r of kept.results as { core_meal_id: number; protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null }[]) {
    if (!preferred.has(r.core_meal_id)) preferred.set(r.core_meal_id, { protein: r.protein_id ?? undefined, veg: r.veg_id ?? undefined, flavor: r.flavor_id ?? undefined, carb: r.carb_id ?? undefined });
  }
  return { settings, planMeals, last, recentCombos, people, brickTags, lunches, personalMeals, useSoon, preferred };
}

/** Find the remix with exactly these bricks, or save a new one. */
async function remixId(env: Env, d: PickedDinner): Promise<number> {
  if (d.remixId) return d.remixId;
  const ids = KINDS.map((k) => d.bricks[k]?.id ?? null);
  // Same swaps → same remix (a named version with those swaps wins, unless it brings its own ingredients)
  const found = await env.DB.prepare(
    `SELECT id FROM remixes WHERE core_meal_id = ? AND protein_id IS ? AND veg_id IS ? AND flavor_id IS ? AND carb_id IS ? AND status != 'draft'
        AND NOT EXISTS (SELECT 1 FROM remix_ingredients ri WHERE ri.remix_id = remixes.id)
      ORDER BY named DESC, id LIMIT 1`,
  ).bind(d.meal.id, ...ids).first<{ id: number }>();
  if (found) return found.id;
  // A new mix (a category with no versions yet) becomes a version, unless one already has that name
  const same = await env.DB.prepare(`SELECT id FROM remixes WHERE core_meal_id = ? AND named = 1 AND status != 'retired' AND lower(title) = lower(?) LIMIT 1`)
    .bind(d.meal.id, d.title).first<{ id: number }>();
  if (same) return same.id;
  const row = await env.DB.prepare(
    `INSERT INTO remixes (core_meal_id, protein_id, veg_id, flavor_id, carb_id, title, named) VALUES (?, ?, ?, ?, ?, ?, 1) RETURNING id`,
  ).bind(d.meal.id, ...ids, d.title).first<{ id: number }>();
  return row!.id;
}

type Existing = { id: number; date: string; kind: string; cook_twice: number; leftover_of: number | null; core_meal_id: number | null; remix_id: number | null; title: string | null;
  protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null };

/** For one day: cook a dinner you picked (pick = core meal id), have leftovers, or a night off of some kind. */
export interface DayChoice { pick?: number; bricks?: Partial<Record<BrickKind, number>>; version?: number; off?: OffKind; leftovers?: boolean; batch?: boolean }

/**
 * Plan a whole week, or (with onlyDate) change one day and keep the rest:
 * no choice = swap a cook night for something else; choice = your pick or a free night.
 */
export async function planWeek(env: Env, hid: number, week: string | null, onlyDate?: string, choice?: DayChoice) {
  const dates = weekDates(week);
  const ctx = await load(env, hid, dates);
  const rand = Math.random;
  const db = env.DB;

  const existing = (await db.prepare(
    `SELECT p.id, p.date, p.kind, p.cook_twice, p.leftover_of, p.remix_id, r.title, r.core_meal_id, r.protein_id, r.veg_id, r.flavor_id, r.carb_id
       FROM plan_days p LEFT JOIN remixes r ON r.id = p.remix_id WHERE p.household_id = ? AND p.date BETWEEN ? AND ?`,
  ).bind(hid, dates[0], dates[6]).all<Existing>()).results;

  const brickById = new Map(ctx.planMeals.flatMap((m) => m.bricks).map((b) => [b.id, b]));
  const mealById = new Map(ctx.planMeals.map((m) => [m.id, m]));
  const asDinner = (e: Existing): PickedDinner | null => {
    const meal = e.core_meal_id ? mealById.get(e.core_meal_id) : undefined;
    if (!meal) return null;
    const bricks: PickedDinner['bricks'] = {};
    for (const k of KINDS) { const id = e[`${k}_id` as const]; const b = id ? brickById.get(id) : undefined; if (b) bricks[k] = b; }
    return { meal, bricks, title: e.title ?? titleFor(meal, bricks), combo: comboKey(meal.id, bricks), remixId: e.remix_id ?? undefined };
  };

  // Layout: a fresh plan uses the house rules; a swap keeps the week's current shape
  let layout = layoutWeek(ctx.settings.dinners_per_week, ctx.settings.cook_twice);
  if (onlyDate) {
    const target = existing.find((e) => e.date === onlyDate);
    if (!choice && (!target || target.kind !== 'cook')) throw new Error('Only a cook night can be swapped');
    layout = dates.map((date) => {
      const e = existing.find((x) => x.date === date);
      return { kind: (e?.kind === 'cook' || e?.kind === 'leftover' ? e.kind : 'free') as 'cook' | 'leftover' | 'free', twice: !!e?.cook_twice, leftoverOf: null };
    });
    const t = dates.indexOf(onlyDate);
    if (t < 0) throw new Error('That day is not in this week');
    if (choice?.off) layout[t] = { kind: 'free', twice: false, leftoverOf: null };
    else if (choice?.leftovers) {
      // Leftovers from the latest dinner cooked earlier this week; that night now cooks double
      const src = [...existing].filter((e) => e.kind === 'cook' && e.date < onlyDate && e.core_meal_id).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (!src) throw new Error('No dinner earlier this week to have leftovers from');
      const s = dates.indexOf(src.date);
      layout[s] = { ...layout[s], twice: true };
      layout[t] = { kind: 'leftover', twice: false, leftoverOf: s };
    }
    else if (choice?.pick != null) layout[t] = { kind: 'cook', twice: target?.kind === 'cook' && !!target.cook_twice, leftoverOf: null };
    else if (choice?.batch !== undefined) {
      // Big batch on/off for a cook night; off also frees its leftover nights
      if (!target || target.kind !== 'cook') throw new Error('Only a night you cook can be a big batch');
      layout[t] = { ...layout[t], twice: choice.batch };
      if (!choice.batch) existing.forEach((e) => { if (e.leftover_of === target.id) layout[dates.indexOf(e.date)] = { kind: 'free', twice: false, leftoverOf: null }; });
    }
  }
  const batchOnly = !!onlyDate && choice?.batch !== undefined;

  const usedMealIds = new Set<number>();
  const usedVeg = new Set<number>();
  const chosen: (PickedDinner | null)[] = dates.map(() => null);
  if (onlyDate) {
    existing.forEach((e) => {
      if (e.kind !== 'cook' || (e.date === onlyDate && !batchOnly)) return;
      const d = asDinner(e); const i = dates.indexOf(e.date);
      if (d && i >= 0) { chosen[i] = d; usedMealIds.add(d.meal.id); if (d.bricks.veg) usedVeg.add(d.bricks.veg.id); }
    });
    const old = existing.find((e) => e.date === onlyDate);
    if (!choice && old?.core_meal_id) usedMealIds.add(old.core_meal_id); // swap means something different
  }

  // Cook-twice nights first so they get the meals that reheat well
  const order = layout.map((l, i) => i).filter((i) => !batchOnly && layout[i].kind === 'cook' && (!onlyDate || dates[i] === onlyDate))
    .sort((a, b) => Number(layout[b].twice) - Number(layout[a].twice));
  let longUsed = chosen.some((d, i) => d && i >= 1 && i <= 5 && (d.meal.minutes ?? 0) > ctx.settings.weeknight_max_min);
  for (const i of order) {
    if (choice?.pick != null) {
      // Your pick: that dinner, with swaps chosen by the usual rules (or its first swaps if nothing fits)
      const full = mealById.get(choice.pick);
      if (!full) throw new Error('Unknown dinner');
      if (!full.versions?.length && !full.bricks.some((b) => b.kind === 'protein')) throw new Error(`${full.name} has no versions yet. Add one in the Meal Bank first.`);
      if (choice.version != null) {
        const v = full.versions?.find((x) => x.id === choice.version);
        if (!v) throw new Error('That version isn\'t part of this dinner');
        chosen[i] = fromVersion(full, v);
        continue;
      }
      // Swaps you chose stay put; any left on "Surprise me" are picked by the usual rules
      const forced = choice.bricks ?? {};
      for (const [k, id] of Object.entries(forced)) if (id != null && !full.bricks.some((b) => b.kind === k && b.id === id)) throw new Error('That swap isn\'t part of this dinner');
      const meal = { ...full, bricks: full.bricks.filter((b) => forced[b.kind] == null || forced[b.kind] === b.id) };
      const d = pickDinner([meal], {
        dayIndex: i, twice: layout[i].twice, usedMealIds: new Set(), usedVeg, recentCombos: ctx.recentCombos,
        daysSince: () => 999, schoolLunch: null, settings: { ...ctx.settings, weeknight_max_min: 1e9 }, rand, longUsed: false,
        useSoon: ctx.useSoon, preferred: Object.keys(forced).length ? undefined : ctx.preferred,
      });
      const bricks: PickedDinner['bricks'] = {};
      if (!d) for (const k of KINDS) { const b = meal.bricks.find((x) => x.kind === k); if (b) bricks[k] = b; }
      chosen[i] = d ?? { meal, bricks, title: titleFor(meal, bricks), combo: comboKey(meal.id, bricks) };
      continue;
    }
    const d = pickDinner(ctx.planMeals, {
      dayIndex: i, twice: layout[i].twice, usedMealIds, usedVeg, recentCombos: ctx.recentCombos,
      daysSince: (id) => (ctx.last.has(id) ? daysBetween(ctx.last.get(id)!, dates[i]) : 999),
      schoolLunch: ctx.lunches.get(dates[i]) ?? null, settings: ctx.settings, rand, longUsed, useSoon: ctx.useSoon, preferred: ctx.preferred,
    });
    if (!d) continue;
    if (i >= 1 && i <= 5 && (d.meal.minutes ?? 0) > ctx.settings.weeknight_max_min) longUsed = true;
    chosen[i] = d; usedMealIds.add(d.meal.id); if (d.bricks.veg) usedVeg.add(d.bricks.veg.id);
  }

  // Save remixes, then rewrite the week (or just the swapped day)
  const remixFor = new Map<number, number>();
  for (const i of order) if (chosen[i]) remixFor.set(i, await remixId(env, chosen[i]!));

  const writes: D1PreparedStatement[] = [];
  const touch = batchOnly ? [] : onlyDate ? [dates.indexOf(onlyDate)] : dates.map((_, i) => i);
  for (const i of touch) {
    const old = existing.find((e) => e.date === dates[i]);
    if (old) writes.push(db.prepare('DELETE FROM plates WHERE plan_day_id = ?').bind(old.id));
  }
  if (!onlyDate) writes.push(db.prepare('DELETE FROM plan_days WHERE household_id = ? AND date BETWEEN ? AND ?').bind(hid, dates[0], dates[6]));
  if (writes.length) await db.batch(writes);

  for (const i of touch) {
    const l = layout[i];
    const d = chosen[i];
    if (onlyDate) {
      // Update the day (or add it if the week was never planned)
      if (l.kind === 'leftover' && l.leftoverOf != null) {
        const src = dates[l.leftoverOf];
        await db.batch([
          db.prepare(
            `INSERT INTO plan_days (household_id, date, kind, remix_id, cook_twice, leftover_of, off_kind)
             SELECT ?, ?, 'leftover', remix_id, 0, id, NULL FROM plan_days WHERE household_id = ? AND date = ?
             ON CONFLICT (household_id, date) DO UPDATE SET kind = 'leftover', remix_id = excluded.remix_id,
               cook_twice = 0, leftover_of = excluded.leftover_of, off_kind = NULL`,
          ).bind(hid, dates[i], hid, src),
          db.prepare('UPDATE plan_days SET cook_twice = 1 WHERE household_id = ? AND date = ?').bind(hid, src),
        ]);
      } else {
        const kind = l.kind === 'cook' && d ? 'cook' : 'free';
        const off = kind === 'free' ? choice?.off ?? (isOffKind(ctx.settings.off_night) ? ctx.settings.off_night : 'fend') : null;
        await db.prepare(
          `INSERT INTO plan_days (household_id, date, kind, remix_id, cook_twice, off_kind) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (household_id, date) DO UPDATE SET kind = excluded.kind, remix_id = excluded.remix_id,
             cook_twice = excluded.cook_twice, leftover_of = NULL, off_kind = excluded.off_kind`,
        ).bind(hid, dates[i], kind, kind === 'cook' ? remixFor.get(i) ?? null : null, kind === 'cook' && l.twice ? 1 : 0, off).run();
      }
    } else {
      const kind = l.kind === 'cook' && !d ? 'free' : l.kind;
      const leftoverDate = l.leftoverOf != null ? dates[l.leftoverOf] : null;
      const off = kind === 'free' ? (isOffKind(ctx.settings.off_night) ? ctx.settings.off_night : 'fend') : null;
      await db.prepare(
        `INSERT INTO plan_days (household_id, date, kind, remix_id, cook_twice, leftover_of, off_kind)
         VALUES (?, ?, ?, ?, ?, (SELECT id FROM plan_days WHERE household_id = ? AND date = ?), ?)`,
      ).bind(hid, dates[i], kind,
        kind === 'cook' ? remixFor.get(i) ?? null : kind === 'leftover' && l.leftoverOf != null ? remixFor.get(l.leftoverOf) ?? null : null,
        l.twice && d ? 1 : 0, hid, leftoverDate, off).run();
    }
    if (l.kind === 'cook' && d) {
      const plates = ctx.people.map((m) => ({ m, p: plateFor(m, d, ctx.brickTags) }));
      await db.batch(plates.map(({ m, p }) => db.prepare(
        `INSERT INTO plates (plan_day_id, member_id, portion, note)
         SELECT id, ?, ?, ? FROM plan_days WHERE household_id = ? AND date = ?`,
      ).bind(m.id, p.portion, p.note, hid, dates[i])));
    }
  }
  // A swapped cook-twice night: its leftover night follows the new meal
  if (batchOnly) {
    const off = isOffKind(ctx.settings.off_night) ? ctx.settings.off_night : 'fend';
    await db.batch([
      db.prepare('UPDATE plan_days SET cook_twice = ? WHERE household_id = ? AND date = ?').bind(choice!.batch ? 1 : 0, hid, onlyDate),
      ...(choice!.batch ? [] : [db.prepare(
        `UPDATE plan_days SET kind = 'free', remix_id = NULL, leftover_of = NULL, off_kind = ?
          WHERE household_id = ? AND leftover_of = (SELECT id FROM plan_days WHERE household_id = ? AND date = ?)`,
      ).bind(off, hid, hid, onlyDate)]),
    ]);
  } else if (onlyDate && choice?.off) {
    // A cook-twice night that's now a night off: its leftover nights become nights off too
    await db.prepare(
      `UPDATE plan_days SET kind = 'free', remix_id = NULL, leftover_of = NULL, off_kind = ?
        WHERE household_id = ? AND leftover_of = (SELECT id FROM plan_days WHERE household_id = ? AND date = ?)`,
    ).bind(choice.off, hid, hid, onlyDate).run();
  } else if (onlyDate) {
    await db.prepare(
      `UPDATE plan_days SET remix_id = (SELECT remix_id FROM plan_days WHERE household_id = ? AND date = ?)
        WHERE household_id = ? AND leftover_of = (SELECT id FROM plan_days WHERE household_id = ? AND date = ?)`,
    ).bind(hid, onlyDate, hid, hid, onlyDate).run();
  }

  // Sunday prep list, keeping anything already ticked off
  const tasks = prepTasks(chosen.map((d, i) => (d ? { index: i, date: dates[i], twice: layout[i].twice, dinner: d } : null)), ctx.personalMeals);
  const done = new Set((await db.prepare('SELECT task FROM prep_tasks WHERE household_id = ? AND week_of = ? AND done = 1')
    .bind(hid, dates[0]).all<{ task: string }>()).results.map((t) => t.task));
  await db.batch([
    db.prepare('DELETE FROM prep_tasks WHERE household_id = ? AND week_of = ?').bind(hid, dates[0]),
    ...tasks.map((t) => db.prepare('INSERT INTO prep_tasks (household_id, week_of, task, for_day, done) VALUES (?, ?, ?, ?, ?)')
      .bind(hid, dates[0], t.task, t.for_day, done.has(t.task) ? 1 : 0)),
  ]);

  await buildList(env, hid, dates[0]);
}

// A remix's steps written out: the category's method with each part's step filled in.
// Used to show and keep the steps of a version that was built from parts.
import type { BrickKind, EditableStep } from '../shared/types';

export type RemixParts = { core_meal_id: number; protein_id: number | null; veg_id: number | null; flavor_id: number | null; carb_id: number | null };
export type MethodRow = { core_meal_id: number; brick_kind: BrickKind | null; title: string | null; text: string | null; timer_min: number | null };
export type BrickStepRow = { brick_id: number; core_meal_id: number; title: string; text: string; timer_min: number | null };

/** Method rows must be in seq order. */
export function stepsFrom(r: RemixParts, method: MethodRow[], steps: BrickStepRow[]): EditableStep[] {
  const out: EditableStep[] = [];
  for (const m of method.filter((x) => x.core_meal_id === r.core_meal_id)) {
    if (m.brick_kind) {
      const id = r[`${m.brick_kind}_id` as const];
      const s = id == null ? null : steps.find((x) => x.brick_id === id && x.core_meal_id === r.core_meal_id) ?? steps.find((x) => x.brick_id === id && x.core_meal_id === 0);
      if (s) out.push({ title: s.title, text: s.text, timer_min: s.timer_min });
    } else if (m.text || m.title) out.push({ title: m.title ?? '', text: m.text ?? '', timer_min: m.timer_min });
  }
  return out;
}

/** Load what stepsFrom needs for one household. */
export async function loadMethod(db: D1Database, hid: number) {
  const [method, bsteps] = await db.batch([
    db.prepare(`SELECT s.core_meal_id, s.brick_kind, s.title, s.text, s.timer_min FROM core_meal_steps s JOIN core_meals c ON c.id = s.core_meal_id
                WHERE c.household_id = ? ORDER BY s.core_meal_id, s.seq`).bind(hid),
    db.prepare('SELECT brick_id, core_meal_id, title, text, timer_min FROM brick_steps'),
  ]);
  return { method: method.results as MethodRow[], steps: bsteps.results as BrickStepRow[] };
}

/** The steps a version shows: its own, or the ones its parts make. */
export const versionSteps = (r: RemixParts & { steps: string | null }, m: { method: MethodRow[]; steps: BrickStepRow[] }): EditableStep[] =>
  r.steps ? (JSON.parse(r.steps) as EditableStep[]) : stepsFrom(r, m.method, m.steps);
export const howText = (steps: EditableStep[]) => steps.map((s) => s.text).filter(Boolean).join('\n');

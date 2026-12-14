import { json, type Data, type Env } from '../env';
import { isOffKind, type Goal, type Household, type HouseholdSettings, type Member } from '../../shared/types';

type MemberRow = Omit<Member, 'goals' | 'avoids' | 'safe_foods' | 'fallbacks' | 'track_numbers' | 'show_calories'> & {
  track_numbers: number;
  show_calories: number;
};

export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data }) => {
  const hid = data.user.household_id;
  const [hh, members, goals, avoids, safe, falls, stores] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, cook_nights, dinners_per_week, off_night, cook_twice, prep_day, weeknight_max_min, no_repeat_weeks FROM households WHERE id = ?').bind(hid),
    env.DB.prepare('SELECT id, name, kind, color, track_numbers, show_calories, target_protein_g, target_fiber_g, target_kcal FROM members WHERE household_id = ? ORDER BY id').bind(hid),
    env.DB.prepare('SELECT g.member_id, g.goal FROM member_goals g JOIN members m ON m.id = g.member_id WHERE m.household_id = ?').bind(hid),
    env.DB.prepare('SELECT a.member_id, a.tag, a.swap_note FROM member_avoids a JOIN members m ON m.id = a.member_id WHERE m.household_id = ?').bind(hid),
    env.DB.prepare('SELECT s.member_id, s.name FROM safe_foods s JOIN members m ON m.id = s.member_id WHERE m.household_id = ?').bind(hid),
    env.DB.prepare('SELECT f.member_id, f.name FROM fallbacks f JOIN members m ON m.id = f.member_id WHERE m.household_id = ? ORDER BY f.rank').bind(hid),
    env.DB.prepare('SELECT id, name FROM stores WHERE household_id = ? ORDER BY id').bind(hid),
  ]);

  const h = hh.results[0] as Omit<Household, 'members' | 'stores'> | undefined;
  if (!h) return json({ error: 'Household not found' }, 404);

  const by = <T extends { member_id: number }>(rows: unknown[], id: number) =>
    (rows as T[]).filter((r) => r.member_id === id);

  const out: Household = {
    ...h,
    stores: stores.results as Household['stores'],
    members: (members.results as MemberRow[]).map((m) => ({
      ...m,
      track_numbers: !!m.track_numbers,
      show_calories: !!m.show_calories,
      goals: by<{ member_id: number; goal: Goal }>(goals.results, m.id).map((r) => r.goal),
      avoids: by<{ member_id: number; tag: string; swap_note: string | null }>(avoids.results, m.id).map(({ tag, swap_note }) => ({ tag, swap_note })),
      safe_foods: by<{ member_id: number; name: string }>(safe.results, m.id).map((r) => r.name),
      fallbacks: by<{ member_id: number; name: string }>(falls.results, m.id).map((r) => r.name),
    })),
  };
  return json(out);
};

const whole = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

// PATCH /api/household { dinners_per_week?, cook_twice?, weeknight_max_min?, off_night? } → week settings
export const onRequestPatch: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as Partial<HouseholdSettings>;
  const sets: string[] = []; const vals: unknown[] = [];
  if ('dinners_per_week' in b) { if (!whole(b.dinners_per_week, 1, 7)) return json({ error: 'Dinners per week: 1 to 7' }, 400); sets.push('dinners_per_week = ?'); vals.push(b.dinners_per_week); }
  if ('cook_twice' in b) { if (!whole(b.cook_twice, 0, 2)) return json({ error: 'Big-batch nights: 0 to 2' }, 400); sets.push('cook_twice = ?'); vals.push(b.cook_twice); }
  if ('weeknight_max_min' in b) { if (!whole(b.weeknight_max_min, 10, 180)) return json({ error: 'Weeknight time limit: 10 to 180 minutes' }, 400); sets.push('weeknight_max_min = ?'); vals.push(b.weeknight_max_min); }
  if ('off_night' in b) { if (!isOffKind(b.off_night)) return json({ error: 'Unknown kind of night' }, 400); sets.push('off_night = ?'); vals.push(b.off_night); }
  if (!sets.length) return json({ error: 'Nothing to change' }, 400);
  await env.DB.prepare(`UPDATE households SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, data.user.household_id).run();
  return json({ ok: true });
};

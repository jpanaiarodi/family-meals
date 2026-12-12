import { json, type Data, type Env } from '../env';
import type { Goal, Household, Member } from '../../shared/types';

type MemberRow = Omit<Member, 'goals' | 'avoids' | 'safe_foods' | 'fallbacks' | 'track_numbers' | 'show_calories'> & {
  track_numbers: number;
  show_calories: number;
};

export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data }) => {
  const hid = data.user.household_id;
  const [hh, members, goals, avoids, safe, falls, stores] = await env.DB.batch([
    env.DB.prepare('SELECT id, name, cook_nights, cook_twice, prep_day, weeknight_max_min, no_repeat_weeks FROM households WHERE id = ?').bind(hid),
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

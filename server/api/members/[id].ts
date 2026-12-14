import { json, type Data, type Env } from '../../env';
import { GOALS, type Goal, type MemberPatch } from '../../../shared/types';

const target = (v: unknown) =>
  v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10000);

// PATCH /api/members/:id: goals, targets, calorie visibility, safe foods, fallbacks
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const owner = await env.DB.prepare('SELECT household_id FROM members WHERE id = ?').bind(id).first<{ household_id: number }>();
  if (!owner || owner.household_id !== data.user.household_id) return json({ error: 'Not found' }, 404);

  let body: MemberPatch;
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }

  const stmts: D1PreparedStatement[] = [];
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of ['target_protein_g', 'target_fiber_g', 'target_kcal'] as const) {
    if (k in body) {
      if (!target(body[k])) return json({ error: `${k} must be a whole number or null` }, 400);
      sets.push(`${k} = ?`); vals.push(body[k]);
    }
  }
  if ('show_calories' in body) { sets.push('show_calories = ?'); vals.push(body.show_calories ? 1 : 0); }
  if (sets.length) stmts.push(env.DB.prepare(`UPDATE members SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id));

  if (body.goals) {
    if (!Array.isArray(body.goals) || !body.goals.every((g): g is Goal => (GOALS as readonly string[]).includes(g)))
      return json({ error: 'Unknown goal' }, 400);
    stmts.push(env.DB.prepare('DELETE FROM member_goals WHERE member_id = ?').bind(id));
    for (const g of new Set(body.goals)) stmts.push(env.DB.prepare('INSERT INTO member_goals (member_id, goal) VALUES (?, ?)').bind(id, g));
  }
  for (const key of ['safe_foods', 'fallbacks'] as const) {
    if (!(key in body)) continue;
    const list = body[key];
    if (!Array.isArray(list) || list.length > 60 || !list.every((x) => typeof x === 'string' && x.trim().length > 0 && x.trim().length <= 60))
      return json({ error: `${key === 'safe_foods' ? 'Safe foods' : 'Fallbacks'}: up to 60 items, each 1–60 characters` }, 400);
    const seen = new Set<string>();
    const names = list.map((x) => x.trim()).filter((n) => !seen.has(n.toLowerCase()) && !!seen.add(n.toLowerCase())); // first spelling wins
    stmts.push(env.DB.prepare(`DELETE FROM ${key} WHERE member_id = ?`).bind(id));
    names.forEach((n, i) => stmts.push(key === 'safe_foods'
      ? env.DB.prepare('INSERT INTO safe_foods (member_id, name) VALUES (?, ?)').bind(id, n)
      : env.DB.prepare('INSERT INTO fallbacks (member_id, name, rank) VALUES (?, ?, ?)').bind(id, n, i + 1)));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
};

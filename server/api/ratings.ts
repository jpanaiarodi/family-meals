import { json, type Data, type Env } from '../env';

// POST /api/ratings { remix_id, date, member_id, thumbs: 1 | -1 | null, ate_it?: boolean }
// Two net thumbs-down retire a remix from the rotation; "Lincoln ate it!" adds it to his safe foods.
export const onRequestPost: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { remix_id?: unknown; date?: unknown; member_id?: unknown; thumbs?: unknown; ate_it?: unknown };
  const remix = Number(b.remix_id), member = Number(b.member_id);
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return json({ error: 'date required' }, 400);
  if (b.thumbs !== undefined && b.thumbs !== null && b.thumbs !== 1 && b.thumbs !== -1) return json({ error: 'thumbs must be 1, -1 or null' }, 400);

  const hid = data.user.household_id;
  const [r, m] = await env.DB.batch([
    env.DB.prepare('SELECT r.id, r.title FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id WHERE r.id = ? AND c.household_id = ?').bind(remix, hid),
    env.DB.prepare('SELECT id, kind FROM members WHERE id = ? AND household_id = ?').bind(member, hid),
  ]);
  const rx = r.results[0] as { id: number; title: string | null } | undefined;
  const mem = m.results[0] as { id: number; kind: string } | undefined;
  if (!rx || !mem) return json({ error: 'Not found' }, 404);

  const old = await env.DB.prepare('SELECT thumbs, ate_it FROM ratings WHERE remix_id = ? AND member_id = ? AND date = ?')
    .bind(remix, member, b.date).first<{ thumbs: number | null; ate_it: number | null }>();
  const thumbs = b.thumbs === undefined ? old?.thumbs ?? null : b.thumbs;
  const ate = b.ate_it === undefined ? old?.ate_it ?? 0 : b.ate_it ? 1 : 0;

  const writes = [
    env.DB.prepare('INSERT OR REPLACE INTO ratings (remix_id, member_id, date, thumbs, ate_it) VALUES (?, ?, ?, ?, ?)').bind(remix, member, b.date, thumbs, ate),
    env.DB.prepare('UPDATE remixes SET last_made = ? WHERE id = ? AND (last_made IS NULL OR last_made < ?)').bind(b.date, remix, b.date),
    env.DB.prepare(`UPDATE remixes SET status = CASE WHEN (SELECT COALESCE(SUM(thumbs), 0) FROM ratings WHERE remix_id = ?) <= -2 THEN 'retired' ELSE 'approved' END
                    WHERE id = ? AND status != 'draft'`).bind(remix, remix),
  ];
  if (ate && mem.kind === 'child' && rx.title) {
    writes.push(env.DB.prepare('INSERT OR IGNORE INTO safe_foods (member_id, name) VALUES (?, ?)').bind(member, rx.title));
  }
  await env.DB.batch(writes);
  const status = await env.DB.prepare('SELECT status FROM remixes WHERE id = ?').bind(remix).first<{ status: string }>();
  return json({ ok: true, retired: status?.status === 'retired' });
};

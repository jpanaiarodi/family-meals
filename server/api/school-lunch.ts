import { json, type Data, type Env } from '../env';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const kid = (env: Env, id: number, hid: number) =>
  env.DB.prepare(`SELECT id FROM members WHERE id = ? AND household_id = ? AND kind = 'child'`).bind(id, hid).first();

// GET /api/school-lunch?member_id= → upcoming school lunches (from 7 days ago on)
export const onRequestGet: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const member = Number(new URL(request.url).searchParams.get('member_id'));
  if (!(await kid(env, member, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const { results } = await env.DB.prepare('SELECT date, item FROM school_lunch WHERE member_id = ? AND date >= ? ORDER BY date')
    .bind(member, since).all<{ date: string; item: string }>();
  return json(results);
};

// PUT /api/school-lunch { member_id, entries: [{ date, item }] } → add or replace those days
export const onRequestPut: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { member_id?: unknown; entries?: unknown };
  const member = Number(b.member_id);
  if (!(await kid(env, member, data.user.household_id))) return json({ error: 'Not found' }, 404);
  if (!Array.isArray(b.entries) || b.entries.length > 200) return json({ error: 'entries must be a list (up to 200)' }, 400);
  const rows: { date: string; item: string }[] = [];
  for (const e of b.entries as Record<string, unknown>[]) {
    const item = typeof e?.item === 'string' ? e.item.trim().slice(0, 80) : '';
    if (typeof e?.date !== 'string' || !DATE.test(e.date) || !item) return json({ error: 'Each entry needs a date and a dish' }, 400);
    rows.push({ date: e.date, item });
  }
  if (rows.length) await env.DB.batch(rows.map((r) =>
    env.DB.prepare('INSERT OR REPLACE INTO school_lunch (member_id, date, item) VALUES (?, ?, ?)').bind(member, r.date, r.item)));
  return json({ ok: true, saved: rows.length });
};

// DELETE /api/school-lunch?member_id=&date=
export const onRequestDelete: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const u = new URL(request.url).searchParams;
  const member = Number(u.get('member_id')); const date = u.get('date') ?? '';
  if (!DATE.test(date) || !(await kid(env, member, data.user.household_id))) return json({ error: 'Not found' }, 404);
  await env.DB.prepare('DELETE FROM school_lunch WHERE member_id = ? AND date = ?').bind(member, date).run();
  return json({ ok: true });
};

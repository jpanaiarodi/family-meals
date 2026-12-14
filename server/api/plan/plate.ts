import { json, type Data, type Env } from '../../env';

// PATCH /api/plan/plate { date, member_id, note } → change one person's plate note for that night.
// (Swapping or re-planning the night writes fresh notes.)
export const onRequestPatch: PagesFunction<Env, string, Data> = async ({ env, data, request }) => {
  const b = (await request.json().catch(() => ({}))) as { date?: unknown; member_id?: unknown; note?: unknown };
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return json({ error: 'date required' }, 400);
  if (typeof b.note !== 'string' || b.note.length > 200) return json({ error: 'Note: up to 200 characters' }, 400);
  const note = b.note.trim();
  const hid = data.user.household_id;
  const r = await env.DB.prepare(
    `UPDATE plates SET note = ?
      WHERE member_id = (SELECT id FROM members WHERE id = ? AND household_id = ?)
        AND plan_day_id = (SELECT id FROM plan_days WHERE household_id = ? AND date = ? AND kind = 'cook')`,
  ).bind(note, Number(b.member_id), hid, hid, b.date).run();
  if (!r.meta.changes) return json({ error: 'No plate for that person that night' }, 404);
  return json({ ok: true });
};

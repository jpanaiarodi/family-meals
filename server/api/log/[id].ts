import { json, type Data, type Env } from '../../env';

// DELETE /api/log/:id → undo something you logged
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const r = await env.DB.prepare('DELETE FROM day_log WHERE id = ? AND member_id IN (SELECT id FROM members WHERE household_id = ?)')
    .bind(Number(params.id), data.user.household_id).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'Not found' }, 404);
};

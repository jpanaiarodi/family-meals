import { json, type Data, type Env } from '../../env';

// PATCH /api/prep/:id { done }
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const body = (await request.json().catch(() => ({}))) as { done?: unknown };
  if (typeof body.done !== 'boolean') return json({ error: 'done must be true or false' }, 400);
  const r = await env.DB.prepare('UPDATE prep_tasks SET done = ? WHERE id = ? AND household_id = ?')
    .bind(body.done ? 1 : 0, Number(params.id), data.user.household_id).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'Not found' }, 404);
};

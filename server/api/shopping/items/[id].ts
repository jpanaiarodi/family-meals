import { json, type Data, type Env } from '../../../env';

const owned = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT source FROM shopping_items WHERE id = ? AND household_id = ?').bind(id, hid).first<{ source: string }>();

// PATCH /api/shopping/items/:id { checked }
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const body = (await request.json().catch(() => ({}))) as { checked?: unknown };
  if (typeof body.checked !== 'boolean') return json({ error: 'checked must be true or false' }, 400);
  await env.DB.prepare('UPDATE shopping_items SET checked = ? WHERE id = ?').bind(body.checked ? 1 : 0, id).run();
  return json({ ok: true });
};

// DELETE /api/shopping/items/:id → only for items added by hand
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const id = Number(params.id);
  const item = await owned(env, id, data.user.household_id);
  if (!item) return json({ error: 'Not found' }, 404);
  if (item.source !== 'extra') return json({ error: 'Planned items come back when the list is rebuilt. Mark the pantry item as "have" instead.' }, 400);
  await env.DB.prepare('DELETE FROM shopping_items WHERE id = ?').bind(id).run();
  return json({ ok: true });
};

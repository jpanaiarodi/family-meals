import { json, type Data, type Env } from '../../../env';

const owned = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT source, ingredient_id, week_of FROM shopping_items WHERE id = ? AND household_id = ?').bind(id, hid)
    .first<{ source: string; ingredient_id: number | null; week_of: string }>();

// PATCH /api/shopping/items/:id { checked } or { store_id }
// A new store is remembered for that food: future lists use it too.
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const hid = data.user.household_id;
  const item = await owned(env, id, hid);
  if (!item) return json({ error: 'Not found' }, 404);
  const body = (await request.json().catch(() => ({}))) as { checked?: unknown; store_id?: unknown };
  if (typeof body.checked === 'boolean') {
    await env.DB.prepare('UPDATE shopping_items SET checked = ? WHERE id = ?').bind(body.checked ? 1 : 0, id).run();
    return json({ ok: true });
  }
  if ('store_id' in body) {
    const store = body.store_id === null ? null : Number(body.store_id);
    if (store !== null && !(await env.DB.prepare('SELECT 1 FROM stores WHERE id = ? AND household_id = ?').bind(store, hid).first()))
      return json({ error: 'Unknown store' }, 400);
    if (item.ingredient_id == null) {
      await env.DB.prepare('UPDATE shopping_items SET store_id = ? WHERE id = ?').bind(store, id).run();
    } else {
      await env.DB.batch([
        env.DB.prepare('UPDATE ingredients SET store_id = ? WHERE id = ?').bind(store, item.ingredient_id),
        env.DB.prepare('UPDATE shopping_items SET store_id = ? WHERE household_id = ? AND ingredient_id = ? AND week_of >= ?')
          .bind(store, hid, item.ingredient_id, item.week_of),
      ]);
    }
    return json({ ok: true });
  }
  return json({ error: 'Send checked or store_id' }, 400);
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

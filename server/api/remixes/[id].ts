import { json, type Data, type Env } from '../../env';

const owned = (env: Env, id: number, hid: number) =>
  env.DB.prepare('SELECT r.id, r.status FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id WHERE r.id = ? AND c.household_id = ?')
    .bind(id, hid).first<{ id: number; status: string }>();

// PATCH /api/remixes/:id { status: 'approved' } → keep an AI idea; the next plan tries it first
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  if (!(await owned(env, id, data.user.household_id))) return json({ error: 'Not found' }, 404);
  const b = (await request.json().catch(() => ({}))) as { status?: unknown };
  if (b.status !== 'approved') return json({ error: 'status must be approved' }, 400);
  await env.DB.prepare(`UPDATE remixes SET status = 'approved' WHERE id = ?`).bind(id).run();
  return json({ ok: true });
};

// DELETE /api/remixes/:id → toss an idea you haven't kept (planned ones stay)
export const onRequestDelete: PagesFunction<Env, 'id', Data> = async ({ env, data, params }) => {
  const id = Number(params.id);
  const r = await owned(env, id, data.user.household_id);
  if (!r) return json({ error: 'Not found' }, 404);
  if (r.status !== 'draft') return json({ error: 'Only ideas you haven\'t kept can be tossed' }, 400);
  const used = await env.DB.prepare('SELECT 1 FROM plan_days WHERE remix_id = ? LIMIT 1').bind(id).first();
  await env.DB.prepare(used ? `UPDATE remixes SET status = 'retired' WHERE id = ?` : 'DELETE FROM remixes WHERE id = ?').bind(id).run();
  return json({ ok: true });
};

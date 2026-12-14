import { json, type Data, type Env } from '../../env';
import type { EditableStep } from '../../../shared/types';
import { Invalid, url } from '../../validate';

// PUT /api/recipes/:remixId { steps: [...] } saves your own version; { steps: null } goes back to the built one
export const onRequestPut: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const owned = await env.DB.prepare(
    'SELECT r.id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id WHERE r.id = ? AND c.household_id = ?',
  ).bind(id, data.user.household_id).first();
  if (!owned) return json({ error: 'Not found' }, 404);

  const body = (await request.json().catch(() => ({}))) as { steps?: unknown };
  if (body.steps === null) {
    await env.DB.prepare('UPDATE remixes SET steps = NULL WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  if (!Array.isArray(body.steps) || body.steps.length === 0 || body.steps.length > 30) return json({ error: 'Give 1 to 30 steps' }, 400);
  const steps: EditableStep[] = [];
  for (const s of body.steps as Record<string, unknown>[]) {
    const title = typeof s?.title === 'string' ? s.title.trim().slice(0, 80) : '';
    const text = typeof s?.text === 'string' ? s.text.trim().slice(0, 1000) : '';
    const t = s?.timer_min;
    const timer_min = typeof t === 'number' && Number.isInteger(t) && t > 0 && t <= 600 ? t : null;
    if (!title && !text) continue;
    steps.push({ title: title || 'Step', text, timer_min });
  }
  if (!steps.length) return json({ error: 'Every step was empty' }, 400);
  await env.DB.prepare('UPDATE remixes SET steps = ? WHERE id = ?').bind(JSON.stringify(steps), id).run();
  return json({ ok: true });
};

// PATCH /api/recipes/:remixId { source_url } → link this version to the recipe you cook from ('' removes it)
export const onRequestPatch: PagesFunction<Env, 'id', Data> = async ({ env, data, params, request }) => {
  const id = Number(params.id);
  const owned = await env.DB.prepare(
    'SELECT r.id FROM remixes r JOIN core_meals c ON c.id = r.core_meal_id WHERE r.id = ? AND c.household_id = ?',
  ).bind(id, data.user.household_id).first();
  if (!owned) return json({ error: 'Not found' }, 404);
  const body = (await request.json().catch(() => ({}))) as { source_url?: unknown };
  try {
    await env.DB.prepare('UPDATE remixes SET source_url = ? WHERE id = ?').bind(url(body.source_url), id).run();
  } catch (e) { if (e instanceof Invalid) return json({ error: e.message }, 400); throw e; }
  return json({ ok: true });
};

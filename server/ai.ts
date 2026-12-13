// Asks Claude for a new remix of one dinner, chosen only from that dinner's own swaps,
// within the household's rules. Claude writes the title and steps; nutrition still comes
// from USDA data on the swaps' ingredients, never from the model.
import type { Env } from './env';
import type { BrickKind, EditableStep } from '../shared/types';

const KINDS: BrickKind[] = ['protein', 'veg', 'flavor', 'carb'];

export interface Suggestion { bricks: Partial<Record<BrickKind, number>>; title: string; why: string; steps: EditableStep[] }
export class AiError extends Error {}

export async function suggestRemix(env: Env, hid: number, mealId: number): Promise<Suggestion> {
  if (!env.ANTHROPIC_API_KEY) throw new AiError('No Claude API key yet. Run: npx wrangler secret put ANTHROPIC_API_KEY');
  const db = env.DB;
  const [meal, bricks, members, goals, avoids, safe, recent] = await db.batch([
    db.prepare('SELECT id, name, minutes FROM core_meals WHERE id = ? AND household_id = ? AND active = 1').bind(mealId, hid),
    db.prepare('SELECT b.id, b.kind, b.name FROM core_meal_bricks x JOIN bricks b ON b.id = x.brick_id WHERE x.core_meal_id = ? ORDER BY b.kind, b.name').bind(mealId),
    db.prepare('SELECT id, name, kind FROM members WHERE household_id = ?').bind(hid),
    db.prepare('SELECT g.member_id, g.goal FROM member_goals g JOIN members m ON m.id = g.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT a.member_id, a.tag, a.swap_note FROM member_avoids a JOIN members m ON m.id = a.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare('SELECT s.member_id, s.name FROM safe_foods s JOIN members m ON m.id = s.member_id WHERE m.household_id = ?').bind(hid),
    db.prepare(`SELECT title, status FROM remixes WHERE core_meal_id = ? AND (status = 'retired' OR id IN
                (SELECT remix_id FROM plan_days WHERE household_id = ? AND date >= date('now', '-42 days'))) LIMIT 20`).bind(mealId, hid),
  ]);
  const m = meal.results[0] as { id: number; name: string; minutes: number | null } | undefined;
  if (!m) throw new AiError('That dinner is not in your rotation');
  const options = bricks.results as { id: number; kind: BrickKind; name: string }[];
  const people = (members.results as { id: number; name: string; kind: string }[]).map((p) => {
    const g = (goals.results as { member_id: number; goal: string }[]).filter((x) => x.member_id === p.id).map((x) => x.goal);
    const a = (avoids.results as { member_id: number; tag: string; swap_note: string | null }[]).filter((x) => x.member_id === p.id)
      .map((x) => (x.swap_note ? `no ${x.tag} (uses ${x.swap_note})` : `no ${x.tag}`));
    const s = (safe.results as { member_id: number; name: string }[]).filter((x) => x.member_id === p.id).map((x) => x.name);
    return `- ${p.name} (${p.kind}): goals ${g.join(', ') || 'none'}${a.length ? `; ${a.join(', ')}` : ''}${s.length ? `; safe foods: ${s.join(', ')}` : ''}`;
  });
  const recentTitles = (recent.results as { title: string | null; status: string }[]).map((r) => `- ${r.title}${r.status === 'retired' ? ' (they disliked it)' : ''}`);

  const prompt = `You plan weeknight family dinners. Suggest ONE fresh version ("remix") of this dinner: ${m.name}${m.minutes ? ` (about ${m.minutes} minutes)` : ''}.

Choose exactly one option per kind, using only these ids:
${KINDS.map((k) => { const o = options.filter((x) => x.kind === k); return o.length ? `${k}: ${o.map((x) => `${x.id}=${x.name}`).join(', ')}` : ''; }).filter(Boolean).join('\n')}

The family:
${people.join('\n')}

Recently made or disliked, so pick something different:
${recentTitles.join('\n') || '- nothing yet'}

Write the recipe for about 3 plates in 4 to 8 short steps, each with a timer in minutes if it involves waiting or cooking. Mention where to set aside a plain portion for a picky child and how to handle anyone's avoided foods. Keep it quick and home-cook friendly. Use °F.

Reply with only this JSON, no other text:
{"protein": <id>, "veg": <id>, "flavor": <id or null>, "carb": <id or null>, "title": "<short appetizing name>", "why": "<one sentence on why this fits the family this week>", "steps": [{"title": "<3-6 words>", "text": "<1-2 sentences>", "timer_min": <number or null>}]}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.AI_MODEL || 'claude-sonnet-5-5', max_tokens: 1500, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(45_000),
  }).catch(() => { throw new AiError('Claude took too long. Try again.'); });
  if (res.status === 401) throw new AiError('Claude rejected the API key. Check ANTHROPIC_API_KEY.');
  if (!res.ok) throw new AiError(`Claude error ${res.status}`);
  const body = (await res.json()) as { content?: { type: string; text?: string }[] };
  const raw = body.content?.find((c) => c.type === 'text')?.text ?? '';
  return checkSuggestion(raw, options);
}

/** Parse Claude's reply and keep only what fits: real ids for this dinner, sane steps. */
export function checkSuggestion(raw: string, options: { id: number; kind: BrickKind }[]): Suggestion {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  let d: Record<string, unknown>;
  try { d = JSON.parse(json); } catch { throw new AiError('Claude sent something unreadable. Try again.'); }
  const bricks: Suggestion['bricks'] = {};
  for (const k of KINDS) {
    const id = d[k] == null ? null : Number(d[k]);
    const has = options.some((o) => o.kind === k);
    if (id == null) { if (has && k !== 'flavor' && k !== 'carb') throw new AiError(`Claude left out the ${k}. Try again.`); continue; }
    if (!options.some((o) => o.id === id && o.kind === k)) throw new AiError(`Claude picked a ${k} this dinner doesn't use. Try again.`);
    bricks[k] = id;
  }
  if (bricks.protein == null) throw new AiError('Claude left out the protein. Try again.');
  const steps = (Array.isArray(d.steps) ? d.steps : []).slice(0, 12).map((s: Record<string, unknown>) => ({
    title: String(s?.title ?? '').slice(0, 80) || 'Step',
    text: String(s?.text ?? '').slice(0, 600),
    timer_min: Number.isInteger(s?.timer_min) && (s.timer_min as number) > 0 && (s.timer_min as number) <= 300 ? (s.timer_min as number) : null,
  })).filter((s) => s.text);
  if (steps.length < 2) throw new AiError('Claude sent too few steps. Try again.');
  return { bricks, title: String(d.title ?? '').slice(0, 80) || 'New remix', why: String(d.why ?? '').slice(0, 200), steps };
}

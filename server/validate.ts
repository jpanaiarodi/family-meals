// Shared checks for anything that saves a list of ingredients.
import type { Env } from './env';
import { UNITS, type IngredientLine } from '../shared/types';

export class Invalid extends Error {}

export const text = (v: unknown, max: number, field: string) => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  if (!s) throw new Invalid(`${field} is required`);
  return s;
};

/** An http(s) link, or null for none. */
export const url = (v: unknown): string | null => {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > 500) throw new Invalid('Link: up to 500 characters');
  const s = v.trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new Invalid('That doesn\'t look like a web link'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:' || !u.hostname.includes('.')) throw new Invalid('That doesn\'t look like a web link');
  return u.toString();
};

export async function ingredientLines(env: Env, v: unknown, required: boolean): Promise<IngredientLine[]> {
  if (!Array.isArray(v) || v.length > 40) throw new Invalid('ingredients must be a list (up to 40)');
  const lines: IngredientLine[] = [];
  for (const r of v as Record<string, unknown>[]) {
    const id = Number(r?.ingredient_id), qty = Number(r?.qty), unit = String(r?.unit ?? '');
    if (!Number.isInteger(id) || !(qty > 0 && qty < 10000) || !(UNITS as readonly string[]).includes(unit)) throw new Invalid('Each ingredient needs a food, an amount and a unit');
    if (lines.some((l) => l.ingredient_id === id)) throw new Invalid('Each food can only be listed once');
    lines.push({ ingredient_id: id, qty: Math.round(qty * 100) / 100, unit });
  }
  if (required && !lines.length) throw new Invalid('Add at least one ingredient');
  if (lines.length) {
    const ph = lines.map(() => '?').join(',');
    const found = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ingredients WHERE id IN (${ph})`).bind(...lines.map((l) => l.ingredient_id)).first<{ n: number }>();
    if ((found?.n ?? 0) !== lines.length) throw new Invalid('One of those foods no longer exists');
  }
  return lines;
}

// Nutrition for a list of ingredient lines, worked out in the browser from the USDA data
// (same rules as the server: impossible numbers are left out and flagged).
import type { IngredientLine, Macros, NutritionRow } from '../shared/types';
import { api } from './api';

const FIXED: Record<string, number> = { lb: 453.6, oz: 28.35, g: 1 };
const MAX_PER_UNIT: Record<string, number> = { cup: 500, tbsp: 40, tsp: 15 };

let rowsOnce: Promise<Map<number, NutritionRow>> | null = null;
/** USDA data for every food, loaded once per visit. */
export const loadNutrition = () =>
  (rowsOnce ??= api.nutrition().then((rs) => new Map(rs.map((r) => [r.id, r]))).catch(() => { rowsOnce = null; return new Map(); }));
export const refreshNutrition = () => { rowsOnce = null; return loadNutrition(); };

export function macrosFor(lines: IngredientLine[], foods: Map<number, NutritionRow>): { macros: Macros; missing: string[] } {
  const macros: Macros = { kcal: 0, protein: 0, fiber: 0 };
  const missing: string[] = [];
  for (const l of lines) {
    const f = foods.get(l.ingredient_id);
    const name = f?.name ?? l.name ?? 'a food';
    const n = f?.nutrients;
    const grams = FIXED[l.unit] ?? f?.unit_grams[l.unit];
    const bad = !n || !grams || n.kcal > 902 || n.protein > 100 || n.fiber > 100
      || grams > (MAX_PER_UNIT[l.unit] ?? 5000) || l.qty * grams > 3000;
    if (bad) { if (!missing.includes(name)) missing.push(name); continue; }
    const g = l.qty * grams!;
    macros.kcal += (g / 100) * n!.kcal; macros.protein += (g / 100) * n!.protein; macros.fiber += (g / 100) * n!.fiber;
  }
  return { macros: { kcal: Math.round(macros.kcal), protein: Math.round(macros.protein), fiber: Math.round(macros.fiber) }, missing };
}

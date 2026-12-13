import type { CoreMeal, EditableStep, NutritionRow, PantryItem, PantryStatus, TodayData, Household, MemberPatch, PersonalWeek, PrepList, Recipe, SessionUser, ShoppingList, WeekPlan } from '../shared/types';

import { ApiError } from './apiError';
import { claudeApi } from './api.claude';
export { ApiError };

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (body as { error?: string }).error ?? res.statusText);
  return body as T;
}

const httpApi = {
  me: () => call<SessionUser>('/me'),
  household: () => call<Household>('/household'),
  plan: (week?: string) => call<WeekPlan>(`/plan${week ? `?week=${week}` : ''}`),
  patchMember: (id: number, patch: MemberPatch) =>
    call<{ ok: true }>(`/members/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  meals: () => call<CoreMeal[]>('/meals'),
  generatePlan: (week: string) => call<{ ok: true }>('/plan/generate', { method: 'POST', body: JSON.stringify({ week }) }),
  swapDay: (date: string) => call<{ ok: true }>('/plan/swap', { method: 'POST', body: JSON.stringify({ date }) }),
  prep: (week: string) => call<PrepList>(`/prep?week=${week}`),
  recipe: (date: string) => call<Recipe>(`/recipe?date=${date}`),
  pantry: () => call<PantryItem[]>('/pantry'),
  today: (date: string) => call<TodayData>(`/today?date=${date}`),
  nutrition: () => call<NutritionRow[]>('/nutrition'),
  lookupNutrition: () => call<{ done: { name: string; matched: string | null }[]; remaining: number; errors?: string[] }>('/nutrition/lookup', { method: 'POST' }),
  patchNutrition: (id: number, body: { fdc_id?: number; unit_grams?: Record<string, number | null>; status?: 'checked' | 'missing' }) =>
    call<{ ok: true }>(`/nutrition/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  setPantry: (ingredientId: number, status: PantryStatus | null, use_soon = false) =>
    call<{ ok: true }>(`/pantry/${ingredientId}`, { method: 'PUT', body: JSON.stringify({ status, use_soon }) }),
  saveRecipe: (remixId: number, steps: EditableStep[] | null) => call<{ ok: true }>(`/recipes/${remixId}`, { method: 'PUT', body: JSON.stringify({ steps }) }),
  rate: (body: { remix_id: number; date: string; member_id: number; thumbs?: 1 | -1 | null; ate_it?: boolean }) =>
    call<{ ok: true; retired: boolean }>('/ratings', { method: 'POST', body: JSON.stringify(body) }),
  checkPrep: (id: number, done: boolean) => call<{ ok: true }>(`/prep/${id}`, { method: 'PATCH', body: JSON.stringify({ done }) }),
  personal: (week: string) => call<PersonalWeek>(`/personal?week=${week}`),
  pick: (personal_meal_id: number, week: string, picked: boolean) =>
    call<{ ok: true }>('/personal/picks', { method: 'PUT', body: JSON.stringify({ personal_meal_id, week, picked }) }),
  shopping: (week: string) => call<ShoppingList>(`/shopping?week=${week}`),
  buildShopping: (week: string) => call<ShoppingList>('/shopping/generate', { method: 'POST', body: JSON.stringify({ week }) }),
  addExtra: (name: string, week: string) => call<{ id: number }>('/shopping/items', { method: 'POST', body: JSON.stringify({ name, week }) }),
  checkItem: (id: number, checked: boolean) => call<{ ok: true }>(`/shopping/items/${id}`, { method: 'PATCH', body: JSON.stringify({ checked }) }),
  deleteItem: (id: number) => call<{ ok: true }>(`/shopping/items/${id}`, { method: 'DELETE' }),
};

// `npm run build:claude` makes the test build that runs inside Claude
// The Claude test build only covers the step-1 screens; newer calls fail there with a clear error.
export const api: typeof httpApi = import.meta.env.VITE_TARGET === 'claude'
  ? new Proxy(claudeApi as unknown as typeof httpApi, {
      get: (t, k: string) => (k in t ? (t as any)[k] : () => Promise.reject(new ApiError(501, 'Not in the Claude test build yet'))),
    })
  : httpApi;

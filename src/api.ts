import type { BrickFull, BrickInput, CoreMeal, DinnerInput, EditableStep, LogEntry, PersonalInput, NutritionRow, PantryItem, PantryStatus, TodayData, Household, MemberPatch, PersonalWeek, PrepList, Recipe, SessionUser, ShoppingList, WeekPlan, HouseholdSettings, OffKind, BrickKind, WeekMeals, VersionInput } from '../shared/types';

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
  addDinner: (d: DinnerInput) => call<{ id: number }>('/meals', { method: 'POST', body: JSON.stringify(d) }),
  editDinner: (id: number, d: DinnerInput) => call<{ ok: true }>(`/meals/${id}`, { method: 'PATCH', body: JSON.stringify(d) }),
  addVersion: (mealId: number, v: VersionInput) => call<{ id: number }>(`/meals/${mealId}/versions`, { method: 'POST', body: JSON.stringify(v) }),
  editVersion: (id: number, v: VersionInput) => call<{ ok: true }>(`/versions/${id}`, { method: 'PUT', body: JSON.stringify(v) }),
  deleteVersion: (id: number) => call<{ ok: true }>(`/versions/${id}`, { method: 'DELETE' }),
  versionsOnly: (mealId: number, on: boolean) => call<{ ok: true }>(`/meals/${mealId}/versions-only`, { method: 'PATCH', body: JSON.stringify({ on }) }),
  removeDinner: (id: number) => call<{ ok: true }>(`/meals/${id}`, { method: 'DELETE' }),
  bricks: () => call<BrickFull[]>('/bricks'),
  suggestRemix: (coreMealId: number) => call<{ id: number; title: string; why: string; steps: EditableStep[] }>('/remixes/suggest', { method: 'POST', body: JSON.stringify({ core_meal_id: coreMealId }) }),
  keepRemix: (id: number) => call<{ ok: true }>(`/remixes/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) }),
  tossRemix: (id: number) => call<{ ok: true }>(`/remixes/${id}`, { method: 'DELETE' }),
  addBrick: (b: BrickInput) => call<{ id: number }>('/bricks', { method: 'POST', body: JSON.stringify(b) }),
  addIngredient: (name: string, section: string, store_id: number | null = null) =>
    call<{ id: number; name: string }>('/ingredients', { method: 'POST', body: JSON.stringify({ name, section, store_id }) }),
  addPersonal: (p: PersonalInput) => call<{ id: number }>('/personal', { method: 'POST', body: JSON.stringify(p) }),
  editPersonal: (id: number, p: PersonalInput) => call<{ ok: true }>(`/personal/${id}`, { method: 'PATCH', body: JSON.stringify(p) }),
  removePersonal: (id: number) => call<{ ok: true }>(`/personal/${id}`, { method: 'DELETE' }),
  generatePlan: (week: string) => call<{ ok: true }>('/plan/generate', { method: 'POST', body: JSON.stringify({ week }) }),
  setDay: (date: string, choice: { core_meal_id: number; bricks?: Partial<Record<BrickKind, number>>; version?: number } | { off: OffKind } | { leftovers: true } | { big_batch: boolean }) =>
    call<{ ok: true }>('/plan/day', { method: 'POST', body: JSON.stringify({ date, ...choice }) }),
  saveSettings: (s: Partial<HouseholdSettings>) => call<{ ok: true }>('/household', { method: 'PATCH', body: JSON.stringify(s) }),
  editPlate: (date: string, member_id: number, note: string) =>
    call<{ ok: true }>('/plan/plate', { method: 'PATCH', body: JSON.stringify({ date, member_id, note }) }),
  swapDay: (date: string) => call<{ ok: true }>('/plan/swap', { method: 'POST', body: JSON.stringify({ date }) }),
  prep: (week: string) => call<PrepList>(`/prep?week=${week}`),
  recipe: (date: string) => call<Recipe>(`/recipe?date=${date}`),
  week: (week: string) => call<WeekMeals>(`/week?week=${week}`),
  pantry: () => call<PantryItem[]>('/pantry'),
  pantryBulk: (names: string[]) => call<{ matched: string[]; added: string[] }>('/pantry/bulk', { method: 'POST', body: JSON.stringify({ names }) }),
  today: (date: string) => call<TodayData>(`/today?date=${date}`),
  log: (entry: LogEntry) => call<{ ok: true }>('/log', { method: 'POST', body: JSON.stringify(entry) }),
  undoLog: (id: number) => call<{ ok: true }>(`/log/${id}`, { method: 'DELETE' }),
  schoolLunch: (memberId: number) => call<{ date: string; item: string }[]>(`/school-lunch?member_id=${memberId}`),
  saveSchoolLunch: (memberId: number, entries: { date: string; item: string }[]) =>
    call<{ ok: true; saved: number }>('/school-lunch', { method: 'PUT', body: JSON.stringify({ member_id: memberId, entries }) }),
  deleteSchoolLunch: (memberId: number, date: string) => call<{ ok: true }>(`/school-lunch?member_id=${memberId}&date=${date}`, { method: 'DELETE' }),
  nutrition: () => call<NutritionRow[]>('/nutrition'),
  lookupNutrition: () => call<{ done: { name: string; matched: string | null }[]; remaining: number; errors?: string[] }>('/nutrition/lookup', { method: 'POST' }),
  deleteFood: (id: number) => call<{ ok: true }>(`/nutrition/${id}`, { method: 'DELETE' }),
  patchNutrition: (id: number, body: { fdc_id?: number; unit_grams?: Record<string, number | null>; status?: 'checked' | 'missing'; name?: string }) =>
    call<{ ok: true }>(`/nutrition/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  setPantry: (ingredientId: number, status: PantryStatus | null, use_soon = false) =>
    call<{ ok: true }>(`/pantry/${ingredientId}`, { method: 'PUT', body: JSON.stringify({ status, use_soon }) }),
  linkRecipe: (remixId: number, source_url: string) => call<{ ok: true }>(`/recipes/${remixId}`, { method: 'PATCH', body: JSON.stringify({ source_url }) }),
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
  setItemStore: (id: number, store_id: number | null) => call<{ ok: true }>(`/shopping/items/${id}`, { method: 'PATCH', body: JSON.stringify({ store_id }) }),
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

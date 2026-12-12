import type { Household, MemberPatch, SessionUser, WeekPlan } from '../shared/types';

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
};

// `npm run build:claude` makes the test build that runs inside Claude
export const api = import.meta.env.VITE_TARGET === 'claude' ? claudeApi : httpApi;

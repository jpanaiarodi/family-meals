// Shapes shared by the API (functions/) and the app (src/).

export const GOALS = [
  'Deficit', 'Maintenance', 'Build muscle', 'More energy', 'Explorer',
  'Gut health', 'Heart health', 'Training fuel', 'Less processed', 'Growing kid',
] as const;
export type Goal = (typeof GOALS)[number];

export interface SessionUser {
  email: string;
  member_id: number;
  name: string;
  household_id: number;
}

export interface Member {
  id: number;
  name: string;
  kind: 'adult' | 'child';
  color: string;
  track_numbers: boolean;
  show_calories: boolean;
  target_protein_g: number | null;
  target_fiber_g: number | null;
  target_kcal: number | null;
  goals: Goal[];
  avoids: { tag: string; swap_note: string | null }[];
  safe_foods: string[];
  fallbacks: string[];
}

export interface Household {
  id: number;
  name: string;
  cook_nights: number;
  cook_twice: number;
  prep_day: number;
  weeknight_max_min: number;
  no_repeat_weeks: number;
  members: Member[];
  stores: { id: number; name: string }[];
}

export interface PlanPlate {
  member_id: number;
  note: string | null;
  portion: number;
}

export interface PlanDay {
  date: string; // YYYY-MM-DD
  kind: 'cook' | 'leftover' | 'out' | 'free' | 'empty';
  title: string | null;
  core_meal: string | null;
  minutes: number | null;
  cook_twice: boolean;
  leftover_of_date: string | null;
  plates: PlanPlate[];
}

export interface WeekPlan {
  week_of: string; // the Sunday
  days: PlanDay[];
}

export interface MemberPatch {
  goals?: Goal[];
  show_calories?: boolean;
  target_protein_g?: number | null;
  target_fiber_g?: number | null;
  target_kcal?: number | null;
}

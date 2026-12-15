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
  cook_nights: number;        // old 4–6 setting, unused
  dinners_per_week: number;   // 1–7 nights you cook
  off_night: OffKind;         // what the other nights default to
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

export const OFF_NIGHTS = {
  out: { label: 'Eating out', emoji: '🍽️', note: 'Dinner out' },
  order: { label: 'Ordering in', emoji: '🥡', note: 'Takeout or delivery' },
  fridge: { label: 'Fridge clean-out', emoji: '🧊', note: "Use up what's open" },
  fend: { label: 'Night off', emoji: '🛋️', note: 'Everyone fends for themselves' },
} as const;
export type OffKind = keyof typeof OFF_NIGHTS;
export const isOffKind = (v: unknown): v is OffKind => typeof v === 'string' && v in OFF_NIGHTS;

export interface HouseholdSettings { dinners_per_week: number; cook_twice: number; weeknight_max_min: number; off_night: OffKind }

export interface PlanDay {
  id: number | null; // null when nothing is planned that day
  date: string; // YYYY-MM-DD
  kind: 'cook' | 'leftover' | 'out' | 'free' | 'empty';
  title: string | null;
  core_meal: string | null;
  minutes: number | null;
  cook_twice: boolean;
  leftover_of_date: string | null;
  off: OffKind | null;        // what a non-cook night is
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
  safe_foods?: string[];   // replaces the whole list
  fallbacks?: string[];    // in the order to offer them
}

// ───────── Meal library ─────────
export type BrickKind = 'protein' | 'veg' | 'flavor' | 'carb';
/** What each kind of swap is called on screen ("carb" shows as Starch: veggies are carbs too). */
export const KIND_LABEL: Record<BrickKind, string> = { protein: 'Protein', veg: 'Veg', flavor: 'Flavor', carb: 'Starch' };
export interface Brick { id: number; kind: BrickKind; name: string }

export interface CoreMeal {
  id: number;
  slot_no: number;
  name: string;
  minutes: number | null;
  favorite: boolean;
  good_cook_twice: boolean;
  source_url: string | null;
  bricks: Brick[];
  remixes: { id: number; title: string | null; last_made: string | null; status: 'draft' | 'approved' | 'retired'; source: 'mine' | 'import' | 'ai' }[];
  /** Your named versions (Soups → Chili, Lentil soup…) */
  versions: DinnerVersion[];
  /** The planner picks only from your named versions */
  versions_only: boolean;
}
export interface DinnerVersion {
  id: number; title: string; source_url: string | null; last_made: string | null;
  bricks: Partial<Record<BrickKind, number | null>>; ingredients: IngredientLine[]; how: string;
}
export interface VersionInput { title: string; source_url: string | null; bricks: Partial<Record<BrickKind, number | null>>; ingredients: IngredientLine[]; how: string }

export type Slot = 'breakfast' | 'lunch' | 'snack';
export interface PersonalMeal {
  id: number;
  member_id: number;
  slot: Slot;
  name: string;
  note: string | null;
  usual: boolean;
  days: 'daily' | 'weekdays' | 'weekends';
  tags: string[];
  shop: boolean;
  picked: boolean; // added for this week
  ingredients: IngredientLine[];
}
export interface PersonalWeek { week_of: string; meals: PersonalMeal[] }

export interface ShoppingItem {
  id: number;
  name: string;
  qty: number | null;
  unit: string | null;
  section: string;   // Produce, Protein, Dairy & eggs, Pantry, Frozen, Extras
  store: string | null;
  store_id: number | null;
  ingredient_id: number | null; // null for typed-in extras
  people: number[];  // member ids
  recipes: string[];
  checked: boolean;
  source: 'plan' | 'extra';
}
export interface ShoppingList { week_of: string; items: ShoppingItem[] }

export interface PrepTask { id: number; task: string; for_day: string | null; done: boolean }
export interface PrepList { week_of: string; tasks: PrepTask[] }

// ───────── Recipes ─────────
export interface Callout { member_id: number; text: string }
export interface RecipeStep { title: string; text: string; timer_min: number | null; callouts: Callout[] }
export interface EditableStep { title: string; text: string; timer_min: number | null }
export interface Rating { member_id: number; thumbs: 1 | -1 | null; ate_it: boolean }
export interface Recipe {
  date: string;
  remix_id: number;
  title: string;
  core_meal: string;
  minutes: number | null;
  cook_twice: boolean;
  custom: boolean;          // your own version of the steps
  source_url: string | null;      // this version's link
  meal_source_url: string | null; // the dinner's link (used when the version has none)
  batch_note: string | null; // what a cook-twice batch covers
  plates: { member_id: number; note: string; macros: Macros | null; missing: number }[];
  /** How tonight's numbers add up: each ingredient for one night (everyone), before any big-batch scaling. */
  nutrition_lines: { ingredient_id: number; name: string; qty: number; unit: string; grams: number | null; kcal: number | null; protein: number | null; problem: string | null }[]; // each person's plate tonight (macros null = no numbers for them)
  ingredients: { name: string; qty: number; unit: string; note: string | null }[];
  steps: RecipeStep[];
  ratings: Rating[];
}

// ───────── Pantry ─────────
export type PantryStatus = 'have' | 'low' | 'out';
export interface PantryItem {
  ingredient_id: number;
  name: string;
  section: string;
  status: PantryStatus | null; // null = not tracked
  use_soon: boolean;
}

// ───────── Nutrition ─────────
export interface Per100g { kcal: number; protein: number; fiber: number; carbs: number; fat: number }
export interface NutritionRow {
  id: number;
  name: string;
  status: 'missing' | 'matched' | 'checked' | 'none';
  fdc_id: number | null;
  fdc_desc: string | null;
  nutrients: Per100g | null;
  unit_grams: Record<string, number>;
  units_used: string[];        // units recipes and meals use, e.g. ["cup","each"]
  units_missing: string[];     // used units with no gram weight yet
  units_suspect: string[];     // used units whose weight looks wrong (not counted until fixed)
  nutrients_suspect: boolean;  // per-100 g numbers that can't be right (wrong USDA match)
}
export interface Macros { kcal: number; protein: number; fiber: number }
export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export interface TodayMeal {
  slot: MealSlot; name: string; note: string | null; counted: boolean; macros: Macros; missing: string[];
  kind: 'planned' | 'swap' | 'skip' | 'extra';
  log_id: number | null;   // set when this came from something you logged (so it can be undone)
}
export interface LogEntry {
  member_id: number; date: string; slot: MealSlot; action: 'swap' | 'skip' | 'extra';
  personal_meal_id?: number; ingredient_id?: number; qty?: number; unit?: string; note?: string;
}
export interface TodayPerson {
  member_id: number;
  track_numbers: boolean;
  show_calories: boolean;
  targets: { protein: number | null; fiber: number | null; kcal: number | null };
  meals: TodayMeal[];
  totals: Macros;
}
export interface WeekMeals { week_of: string; days: TodayData[] }
export interface TodayData { date: string; people: TodayPerson[]; missing_data: number }

// ───────── Editing meals ─────────
export interface IngredientLine { ingredient_id: number; qty: number; unit: string; name?: string }
export interface BrickFull extends Brick { ingredients: IngredientLine[]; step: EditableStep | null }
export interface DinnerInput { name: string; minutes: number | null; favorite: boolean; good_cook_twice: boolean; brick_ids: number[]; source_url?: string | null }
export interface BrickInput { kind: BrickKind; name: string; ingredients: IngredientLine[]; step: EditableStep }
export interface PersonalInput {
  member_id: number; slot: Slot; name: string; note: string | null; days: 'daily' | 'weekdays' | 'weekends';
  usual: boolean; shop: boolean; tags: string[]; ingredients: IngredientLine[];
}
export const UNITS = ['each', 'cup', 'tbsp', 'tsp', 'oz', 'lb', 'g', 'slice', 'can', 'bag', 'box', 'jar', 'pack', 'head', 'bunch', 'pint', 'serving'] as const;
export const SECTIONS = ['Produce', 'Protein', 'Dairy & eggs', 'Pantry', 'Frozen', 'Other'] as const;

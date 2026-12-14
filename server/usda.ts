// USDA FoodData Central: find each ingredient's food, read its nutrients per 100 g
// and its portion weights (1 cup, 1 large, 1 tbsp). Free key: fdc.nal.usda.gov/api-key-signup

export interface Per100 { kcal: number; protein: number; fiber: number; carbs: number; fat: number }
export interface Match { fdc_id: number; description: string; nutrients: Per100; unit_grams: Record<string, number> }

// Search terms that land on the right USDA entry (SR Legacy / Foundation names)
export const QUERY: Record<string, string> = {
  'Bell peppers': 'Peppers, sweet, red, raw', 'Yellow onion': 'Onions, raw', 'Carrots': 'Carrots, raw',
  'Broccoli': 'Broccoli, raw', 'Green beans': 'Beans, snap, green, raw', 'Cucumber': 'Cucumber, with peel, raw',
  'Lemons': 'Lemons, raw, without peel', 'Limes': 'Limes, raw', 'Garlic': 'Garlic, raw',
  'Butter lettuce': 'Lettuce, butterhead, raw', 'Mixed greens': 'Lettuce, green leaf, raw', 'Spinach': 'Spinach, raw',
  'Cherry tomatoes': 'Tomatoes, red, ripe, raw, year round average', 'Sweet potatoes': 'Sweet potato, raw, unprepared',
  'Kabocha squash': 'Squash, winter, all varieties, raw', 'Red cabbage': 'Cabbage, red, raw', 'Berries': 'Blueberries, raw',
  'Bananas': 'Bananas, raw', 'Apples': 'Apples, raw, with skin', 'Pineapple': 'Pineapple, raw, all varieties',
  'Avocados': 'Avocados, raw, all commercial varieties', 'Snap peas': 'Peas, edible-podded, raw', 'Arugula': 'Arugula, raw',
  'Zucchini': 'Squash, summer, zucchini, includes skin, raw',
  'Whole chicken': 'Chicken, broilers or fryers, meat and skin, raw', 'Ground turkey': 'Turkey, ground, raw',
  'Ground beef': 'Beef, ground, 90% lean meat / 10% fat, raw', 'Salmon fillets': 'Fish, salmon, Atlantic, farmed, raw',
  'Chicken meatballs': 'Chicken, ground, raw', 'Chicken thighs': 'Chicken, broilers or fryers, thigh, meat only, raw',
  'Chicken breast': 'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw', 'Shrimp': 'Crustaceans, shrimp, raw',
  'Tofu': 'Tofu, firm, prepared with calcium sulfate', 'Plant-based crumble': 'Veggie burgers or soyburgers, unprepared',
  'Smoked salmon': 'Fish, salmon, chinook, smoked', 'Sliced turkey': 'Turkey breast, sliced, prepackaged',
  'Eggs': 'Egg, whole, raw, fresh', 'Egg whites': 'Egg, white, raw, fresh', 'Plain Greek yogurt': 'Yogurt, Greek, plain, nonfat',
  'Shredded cheese': 'Cheese, cheddar', 'Milk': 'Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and vitamin D',
  'String cheese': 'Cheese, mozzarella, low moisture, part-skim', 'Cheddar cheese': 'Cheese, cheddar',
  'Parmesan': 'Cheese, parmesan, grated', 'Almond milk': 'Beverages, almond milk, unsweetened, shelf stable',
  'Rice': 'Rice, white, long-grain, regular, raw, enriched', 'Quinoa': 'Quinoa, uncooked', 'Red lentil pasta': 'Lentils, raw',
  'Flour tortillas': 'Tortillas, ready-to-bake or -fry, flour', 'Corn tortillas': 'Tortillas, ready-to-bake or -fry, corn',
  'Teriyaki sauce': 'Sauce, teriyaki, ready-to-serve', 'Marinara': 'Sauce, pasta, spaghetti/marinara, ready-to-serve',
  'Dried herbs': 'Spices, oregano, dried', 'Oats': 'Cereals, oats, regular and quick, not fortified, dry',
  'Chia seeds': 'Seeds, chia seeds, dried', 'Peanut butter': 'Peanut butter, smooth style, without salt',
  'Almond butter': 'Nuts, almond butter, plain, without salt added', 'Granola': 'Cereals ready-to-eat, granola, homemade',
  'Whole-grain bread': 'Bread, whole-wheat, commercially prepared', 'Burger buns': 'Rolls, hamburger or hotdog, plain',
  'Hummus': 'Hummus, commercial', 'White beans': 'Beans, white, mature seeds, canned',
  'Chickpeas': 'Chickpeas (garbanzo beans, bengal gram), mature seeds, canned, drained solids',
  'Crackers': 'Crackers, whole-wheat', 'Tuna': 'Fish, tuna, light, canned in water, drained solids',
  'Waffles': 'Waffles, plain, frozen, ready -to-heat', 'Edamame': 'Edamame, frozen, prepared', 'Fish sticks': 'Fish sticks, frozen, prepared',
};

const API = 'https://api.nal.usda.gov/fdc/v1';
const NUTRIENT: Record<keyof Per100, number[]> = {
  kcal: [1008, 2048, 2047], protein: [1003], fiber: [1079], carbs: [1005], fat: [1004],
};

type DetailNutrient = { nutrient?: { id?: number }; amount?: number; nutrientId?: number; value?: number };
type Portion = { gramWeight?: number; amount?: number; modifier?: string; portionDescription?: string; measureUnit?: { name?: string } };
export interface FoodDetail { fdcId: number; description: string; foodNutrients?: DetailNutrient[]; foodPortions?: Portion[] }

/** Nutrients per 100 g from a FoodData Central food. Energy falls back to the Atwater figures on Foundation foods. */
export function readNutrients(food: FoodDetail): Per100 {
  const amount = (ids: number[]) => {
    for (const id of ids) {
      const n = food.foodNutrients?.find((x) => (x.nutrient?.id ?? x.nutrientId) === id);
      const v = n?.amount ?? n?.value;
      if (typeof v === 'number') return v;
    }
    return 0;
  };
  const out = {} as Per100;
  for (const k of Object.keys(NUTRIENT) as (keyof Per100)[]) out[k] = Math.round(amount(NUTRIENT[k]) * 10) / 10;
  return out;
}

const EACH = /\b(each|whole|medium|large|small|fruit|nlea serving|egg|pepper|onion|lemon|lime|banana|apple|cucumber|zucchini|potato|tortilla|waffle|clove|stick|roll|slice)\b/i;

/** Grams in 1 cup, 1 tbsp and 1 "each", from the food's own portions. */
export function readPortions(food: FoodDetail): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of food.foodPortions ?? []) {
    const g = p.gramWeight, amt = p.amount && p.amount > 0 ? p.amount : 1;
    if (!g) continue;
    const label = `${p.measureUnit?.name ?? ''} ${p.modifier ?? ''} ${p.portionDescription ?? ''}`.toLowerCase();
    const per = Math.round((g / amt) * 10) / 10;
    if (/\bcups?\b/.test(label)) out.cup ??= per;
    else if (/\b(tbsp|tablespoons?)\b/.test(label)) out.tbsp ??= per;
    else if (/\b(tsp|teaspoons?)\b/.test(label)) out.tsp ??= per;
    else if (!/\b(oz|lb|pound|ounce|g|package|pkg|container|dozen|bag|box|jar|can|bottle|loaf|bunch)\b/.test(label) && EACH.test(label)) out.each ??= per;
  }
  if (out.cup && !out.tbsp) out.tbsp = Math.round((out.cup / 16) * 10) / 10;
  if (out.tsp && !out.tbsp) out.tbsp = Math.round(out.tsp * 3 * 10) / 10;
  return out;
}

/** An error USDA gave for one food: no point retrying it. */
export class UsdaRejected extends Error {}

async function get<T>(url: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error('USDA took too long to answer. Try again in a minute.');
  }
  if (res.status === 403) throw new Error('USDA rejected the key. Check USDA_API_KEY.');
  if (res.status === 429) throw new Error('USDA rate limit reached. Try again in an hour.');
  if (res.status === 400 || res.status === 404) throw new UsdaRejected(`USDA couldn't use that search (${res.status})`);
  if (!res.ok) throw new Error(`USDA error ${res.status}`);
  return res.json() as Promise<T>;
}

export async function fetchFood(key: string, fdcId: number): Promise<Match> {
  const food = await get<FoodDetail>(`${API}/food/${fdcId}?api_key=${encodeURIComponent(key)}`);
  return { fdc_id: food.fdcId, description: food.description, nutrients: readNutrients(food), unit_grams: readPortions(food) };
}

/** Best USDA match for an ingredient: an exact description first, else the top whole-food result. */
async function search(key: string, query: string, dataType: string) {
  const params = new URLSearchParams({ api_key: key, query, pageSize: '10', dataType });
  return (await get<{ foods?: { fdcId: number; description: string }[] }>(`${API}/foods/search?${params}`)).foods ?? [];
}

/** Best USDA match for an ingredient: an exact description first, else the top whole-food result. */
export async function lookup(key: string, name: string): Promise<Match | null> {
  const curated = QUERY[name];
  const attempts = curated ? [curated, name] : [name];
  for (const query of attempts) {
    // Some symbols (%, /, parentheses) can make USDA reject a search; then try simpler words
    const variants = [query, query.replace(/[^A-Za-z0-9, ]+/g, ' ').replace(/\s+/g, ' ').trim()];
    for (const q of [...new Set(variants)]) {
      let foods: { fdcId: number; description: string }[] = [];
      try {
        foods = await search(key, q, 'Foundation,SR Legacy');
        if (!foods.length) foods = await search(key, q, 'Survey (FNDDS)');
      } catch (e) {
        if (e instanceof UsdaRejected) continue;
        throw e;
      }
      if (!foods.length) continue;
      const exact = foods.find((f) => f.description.toLowerCase() === query.toLowerCase());
      return fetchFood(key, (exact ?? foods[0]).fdcId);
    }
  }
  return null;
}

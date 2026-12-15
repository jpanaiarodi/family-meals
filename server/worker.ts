// Worker entry: serves the built app from ./dist and the API under /api/*.
// Each route keeps the small handler signature it had as a Pages Function.
import { json, type Env } from './env';
import { onRequest as auth } from './api/_middleware';
import { onRequestGet as me } from './api/me';
import { onRequestGet as weekMeals } from './api/week';
import { onRequestGet as household, onRequestPatch as patchHousehold } from './api/household';
import { onRequestGet as plan } from './api/plan';
import { onRequestPatch as patchMember } from './api/members/[id]';
import { onRequestGet as meals, onRequestPost as addMeal } from './api/meals';
import { onRequestPatch as patchMeal, onRequestDelete as deleteMeal } from './api/meals/[id]';
import { onRequestPost as addVersion, onRequestPut as putVersion, onRequestDelete as deleteVersion, onRequestPatch as versionsOnly } from './api/versions';
import { onRequestGet as bricks, onRequestPost as addBrick } from './api/bricks';
import { onRequestPost as addIngredient } from './api/ingredients';
import { onRequestPost as suggestRemix } from './api/remixes/suggest';
import { onRequestPatch as patchRemix, onRequestDelete as deleteRemix } from './api/remixes/[id]';
import { onRequestPost as addPersonal } from './api/personal';
import { onRequestPatch as patchPersonal, onRequestDelete as deletePersonal } from './api/personal/[id]';
import { onRequestPost as generatePlan } from './api/plan/generate';
import { onRequestPost as swapDay } from './api/plan/swap';
import { onRequestPost as setDay } from './api/plan/day';
import { onRequestPatch as editPlate } from './api/plan/plate';
import { onRequestGet as prep } from './api/prep';
import { onRequestGet as recipe } from './api/recipe';
import { onRequestPut as putRecipe, onRequestPatch as linkRecipe } from './api/recipes/[id]';
import { onRequestPost as rate } from './api/ratings';
import { onRequestGet as pantry, onRequestPost as pantryBulk } from './api/pantry';
import { onRequestPut as putPantry } from './api/pantry/[id]';
import { onRequestGet as nutrition } from './api/nutrition';
import { onRequestPost as nutritionLookup } from './api/nutrition/lookup';
import { onRequestPatch as patchNutrition, onRequestDelete as deleteFood } from './api/nutrition/[id]';
import { onRequestGet as todayRoute } from './api/today';
import { onRequestPost as addLog } from './api/log';
import { onRequestDelete as deleteLog } from './api/log/[id]';
import { onRequestGet as getLunch, onRequestPut as putLunch, onRequestDelete as deleteLunch } from './api/school-lunch';
import { onRequestPatch as patchPrep } from './api/prep/[id]';
import { onRequestGet as personal } from './api/personal';
import { onRequestPut as putPick } from './api/personal/picks';
import { onRequestGet as shopping } from './api/shopping';
import { onRequestPost as generate } from './api/shopping/generate';
import { onRequestPost as addItem } from './api/shopping/items';
import { onRequestPatch as patchItem, onRequestDelete as deleteItem } from './api/shopping/items/[id]';

type Handler = (ctx: any) => Promise<Response> | Response;
const routes: [method: string, pattern: RegExp, handler: Handler, keys: string[]][] = [
  ['GET', /^\/api\/me$/, me, []],
  ['GET', /^\/api\/household$/, household, []],
  ['GET', /^\/api\/week$/, weekMeals, []],
  ['PATCH', /^\/api\/household$/, patchHousehold, []],
  ['GET', /^\/api\/plan$/, plan, []],
  ['PATCH', /^\/api\/members\/(\d+)$/, patchMember, ['id']],
  ['GET', /^\/api\/meals$/, meals, []],
  ['POST', /^\/api\/meals$/, addMeal, []],
  ['PATCH', /^\/api\/meals\/(\d+)$/, patchMeal, ['id']],
  ['DELETE', /^\/api\/meals\/(\d+)$/, deleteMeal, ['id']],
  ['POST', /^\/api\/meals\/(\d+)\/versions$/, addVersion, ['id']],
  ['PATCH', /^\/api\/meals\/(\d+)\/versions-only$/, versionsOnly, ['id']],
  ['PUT', /^\/api\/versions\/(\d+)$/, putVersion, ['id']],
  ['DELETE', /^\/api\/versions\/(\d+)$/, deleteVersion, ['id']],
  ['GET', /^\/api\/bricks$/, bricks, []],
  ['POST', /^\/api\/bricks$/, addBrick, []],
  ['POST', /^\/api\/ingredients$/, addIngredient, []],
  ['POST', /^\/api\/remixes\/suggest$/, suggestRemix, []],
  ['PATCH', /^\/api\/remixes\/(\d+)$/, patchRemix, ['id']],
  ['DELETE', /^\/api\/remixes\/(\d+)$/, deleteRemix, ['id']],
  ['POST', /^\/api\/personal$/, addPersonal, []],
  ['PATCH', /^\/api\/personal\/(\d+)$/, patchPersonal, ['id']],
  ['DELETE', /^\/api\/personal\/(\d+)$/, deletePersonal, ['id']],
  ['POST', /^\/api\/plan\/generate$/, generatePlan, []],
  ['POST', /^\/api\/plan\/swap$/, swapDay, []],
  ['POST', /^\/api\/plan\/day$/, setDay, []],
  ['PATCH', /^\/api\/plan\/plate$/, editPlate, []],
  ['GET', /^\/api\/prep$/, prep, []],
  ['GET', /^\/api\/recipe$/, recipe, []],
  ['PUT', /^\/api\/recipes\/(\d+)$/, putRecipe, ['id']],
  ['PATCH', /^\/api\/recipes\/(\d+)$/, linkRecipe, ['id']],
  ['POST', /^\/api\/ratings$/, rate, []],
  ['GET', /^\/api\/pantry$/, pantry, []],
  ['POST', /^\/api\/pantry\/bulk$/, pantryBulk, []],
  ['PUT', /^\/api\/pantry\/(\d+)$/, putPantry, ['id']],
  ['GET', /^\/api\/nutrition$/, nutrition, []],
  ['POST', /^\/api\/nutrition\/lookup$/, nutritionLookup, []],
  ['PATCH', /^\/api\/nutrition\/(\d+)$/, patchNutrition, ['id']],
  ['DELETE', /^\/api\/nutrition\/(\d+)$/, deleteFood, ['id']],
  ['GET', /^\/api\/today$/, todayRoute, []],
  ['POST', /^\/api\/log$/, addLog, []],
  ['DELETE', /^\/api\/log\/(\d+)$/, deleteLog, ['id']],
  ['GET', /^\/api\/school-lunch$/, getLunch, []],
  ['PUT', /^\/api\/school-lunch$/, putLunch, []],
  ['DELETE', /^\/api\/school-lunch$/, deleteLunch, []],
  ['PATCH', /^\/api\/prep\/(\d+)$/, patchPrep, ['id']],
  ['GET', /^\/api\/personal$/, personal, []],
  ['PUT', /^\/api\/personal\/picks$/, putPick, []],
  ['GET', /^\/api\/shopping$/, shopping, []],
  ['POST', /^\/api\/shopping\/generate$/, generate, []],
  ['POST', /^\/api\/shopping\/items$/, addItem, []],
  ['PATCH', /^\/api\/shopping\/items\/(\d+)$/, patchItem, ['id']],
  ['DELETE', /^\/api\/shopping\/items\/(\d+)$/, deleteItem, ['id']],
];

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    let handler: Handler | null = null;
    const params: Record<string, string> = {};
    for (const [method, pattern, h, keys] of routes) {
      const m = url.pathname.match(pattern);
      if (m && method === request.method) {
        handler = h;
        keys.forEach((k, i) => (params[k] = m[i + 1]));
        break;
      }
    }

    const context = {
      request, env, params, data: {},
      waitUntil: ctx.waitUntil.bind(ctx),
      passThroughOnException: () => {},
      functionPath: url.pathname,
      next: async () => (handler ? handler(context) : json({ error: 'Not found' }, 404)),
    };
    return auth(context as any);
  },
};

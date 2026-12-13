# Family Meal Planner

Meal planning, pantry, shopping and macro tracking for Jaime, Courtney and Lincoln.
Design mockup: the "Family Meal Planner" canvas (8 phone screens).

## Stack (all Cloudflare + GitHub)

| Piece | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript, installable PWA | One app for phone and desktop, add to home screen |
| Hosting | Cloudflare Worker with static assets, deploys on push to `main` (Workers Builds) | Cloudflare's current default for full-stack apps |
| API | Same Worker, `/api/*` routes in `server/` | Same repo, no separate server |
| Database | Cloudflare D1 (SQLite), bound as `DB` | `db/schema.sql` + `db/seed.sql` |
| Login | Cloudflare Access (Zero Trust), email one-time code | Joint household login with zero auth code to write; the API reads the `Cf-Access-Authenticated-User-Email` header and maps it to `users` |
| AI | Claude API, called only from a Function; key stored as a Pages secret | Remix ideas + draft recipes. Never computes macros. |
| Nutrition | USDA FoodData Central API (free key), results cached on `ingredients.fdc_id` | Real numbers for protein, fiber, calories |

## Run it locally (try changes before they go live)

One time:
```bash
npm install
npm run local:setup     # local database with the family + sample data, signs you in as Jaime
```

Every time:
```bash
npm run local           # opens http://localhost:5173 — edits to src/ show up instantly
```
Stop it with Ctrl+C. `npm run local:reset` starts the local database over.

The local database is separate from the real one: nothing you click here touches the live app.
`.dev.vars` signs you in as Jaime on localhost only. It never works on a real domain.

## Deploy (one time)

1. ✅ `npx wrangler d1 create family-meals`, id in `wrangler.toml`
2. ✅ `npm run db:migrate:remote && npm run db:seed:remote`, plus your two emails in `users`
3. Cloudflare dashboard → Workers & Pages → **Create application** → **Import a repository** → `family-meals`. Build command `npm run build`, deploy command `npx wrangler deploy`. Every push to `main` then deploys.
4. On the Worker's **Domains** tab, use **Enable Access** on the workers.dev URL (and on preview URLs). Allow your two emails, login by one-time email code.
5. Copy the Access application's **AUD tag** and your **team name** into `wrangler.toml` (`ACCESS_AUD`, `ACCESS_TEAM`) and push.
6. Later, for AI and macros: `npx wrangler secret put ANTHROPIC_API_KEY` and `USDA_API_KEY`

The API verifies the Access token on every request, so the app stays locked even if someone finds the URL.

## Shipping a change

1. Claude builds and tests it on a branch, then merges to `main` when you say "ship it".
2. On your Mac: `git pull && npm run deploy`. That builds the app, applies any new database migrations (`migrations/`), and uploads it.

Data changes now ship as migrations too, so there are no separate seed commands.

## What's in step 1

| Path | What it does |
|---|---|
| `server/worker.ts` | Serves the app and routes `/api/*` |
| `server/api/_middleware.ts` | Verifies the Access login and maps the email to a family member |
| `GET /api/me` | Who's signed in |
| `GET /api/household` | Members, goals, targets, avoids, safe foods, fallbacks, stores |
| `PATCH /api/members/:id` | Save goals, targets, show-calories (validated) |
| `GET /api/plan?week=` | The 7 days of a week with each person's plate |
| `src/` | React app: Plan and Family screens working, the rest stubbed. Bottom tabs on phones, sidebar and 7-column week on desktop. Installable to the home screen. |

## House rules the planner enforces

- 5 cook nights (4–6 adjustable), 2 of them cook-twice → leftover nights + Jaime's lunches
- Weeknight dinners ≤ 30 min; meals marked `favorite` may run longer
- Sunday is prep day: the planner writes `prep_tasks` from the coming week (roast chickens, cube kabocha, wash produce, make crema/slaw)
- No remix repeats within 3 weeks; "Due" meals get priority
- Skip a dinner that matches Lincoln's school lunch that day
- Courtney's plate: anything tagged `dairy` becomes a Violife/dairy-free swap, and anything tagged `corn` gets swapped out (corn tortillas → flour tortillas or lettuce cups)
- Lincoln: each dinner has his version or a ranked fallback (parfait, cereal, …); "Explorer" adds one new-food bite a week next to a safe food
- Shopping list = plan − pantry (low/out added), split by store: Whole Foods, Giant, Thrive Market (Thrive is online, so its list goes out early enough to arrive before Sunday prep)

## Build order

1. ✅ **Foundations:** repo, Pages, D1, Access, schema + seed, `/api/me`
2. **Family & goals:** members, goals dropdown, targets, avoids, safe foods
3. ✅ **Meal library:** core 10 with swaps, everyone's breakfast/lunch/snack meals, shopping list by section, recipe or person (branch `meal-library`). Recipes + cook mode added in `recipes`
4. ✅ **Week planner:** Plan my week, swap any night, per-person plates, Sunday prep list, shopping list refresh (rules tested over 200 simulated weeks)
5. ✅ **Shopping + pantry:** list built from the plan; Pantry tab (have/low/out, use soon → the planner works it in)
6. ✅ **Today + macros:** each person's day from the plan, protein/fiber/calories from USDA vs targets; Family → Nutrition data to review matches
6½. ✅ **Recipes + cook mode:** a recipe for every planned dinner built from its swaps, per-person callouts, timers, full-screen cook mode, your own versions, after-dinner ratings
7. ✅ **AI remixes:** ✨ Suggest a remix on any dinner (Claude picks from that dinner's own swaps and writes the steps; keep or toss; kept ones are planned first). Needs `npx wrangler secret put ANTHROPIC_API_KEY`.
8. ✅ **The rest:** school lunch menu (paste the month), log swaps/skips/extras on Today, cook-twice batches cover leftover lunches, add/edit dinners, swaps and personal meals
9. ✅ **Desktop layout:** (≥1100 px) everyone side by side on Today, ingredients beside steps on recipes, 2–3 columns on Meals, Shop and Pantry

## Not yet filled in

- Sign-in emails, adult targets, real core-10 recipes, school menu

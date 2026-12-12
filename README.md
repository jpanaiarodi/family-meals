# Family Meal Planner

Meal planning, pantry, shopping and macro tracking for Jaime, Courtney and Lincoln.
Design mockup: the "Family Meal Planner" canvas (8 phone screens).

## Stack (all Cloudflare + GitHub)

| Piece | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript, installable PWA | One app for phone and desktop, add to home screen |
| Hosting | Cloudflare Pages, deploys on push to `main` | Your current setup |
| API | Pages Functions (`/functions/api/*`) | Same repo, Workers runtime, no separate server |
| Database | Cloudflare D1 (SQLite), bound as `DB` | `db/schema.sql` + `db/seed.sql` |
| Login | Cloudflare Access (Zero Trust), email one-time code | Joint household login with zero auth code to write; the API reads the `Cf-Access-Authenticated-User-Email` header and maps it to `users` |
| AI | Claude API, called only from a Function; key stored as a Pages secret | Remix ideas + draft recipes. Never computes macros. |
| Nutrition | USDA FoodData Central API (free key), results cached on `ingredients.fdc_id` | Real numbers for protein, fiber, calories |

## Run it locally (5 minutes)

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local      # creates the local D1 database
npm run db:seed:local         # loads the family + a sample week, and a dev login
npm run pages:dev             # http://localhost:8788
```

Copy `.dev.vars.example` to `.dev.vars` first. It signs you in as Jaime on localhost only. It never works on a real domain.

## Deploy (one time)

1. `npx wrangler d1 create family-meals` and paste the `database_id` into `wrangler.toml`
2. `npm run db:migrate:remote && npm run db:seed:remote`
3. Add your real emails: `npx wrangler d1 execute family-meals --remote --command "INSERT INTO users VALUES ('you@…',1),('courtney@…',2)"`
4. Push to GitHub, then in Cloudflare create a Pages project from the repo: build `npm run build`, output `dist`, and bind D1 as `DB` (Settings → Bindings)
5. Zero Trust → Access → add a self-hosted application on your Pages domain **and** `*.<project>.pages.dev`, allow your two emails, login by one-time email code
6. Copy that application's AUD tag and your team name into `wrangler.toml` (`ACCESS_AUD`, `ACCESS_TEAM`)
7. Later, for AI and macros: `npx wrangler pages secret put ANTHROPIC_API_KEY` and `USDA_API_KEY`

The API verifies the Access JWT on every request, so the app stays locked even if someone finds the `pages.dev` URL.

## What's in step 1

| Path | What it does |
|---|---|
| `functions/api/_middleware.ts` | Verifies the Access login and maps the email to a family member |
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
3. **Meal library:** core 10, bricks, remixes, recipes, link import
4. **Week planner + rules engine:** the rules above, plus the Sunday prep list
5. **Shopping + pantry:** per-store lists, have/low/out, use-soon
6. **Today + tracking:** autopilot defaults, USDA macros, per-person bars
7. **AI remixes:** draft → cook → 👍 → joins the rotation
8. **Desktop layout:** 7-column week, side panel for shopping/pantry

## Not yet filled in

- Sign-in emails, adult targets, real core-10 recipes, school menu

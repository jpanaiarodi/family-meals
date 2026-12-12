-- Family Meal Planner · Cloudflare D1 (SQLite) schema
-- Applied by: npx wrangler d1 migrations apply family-meals [--remote]

PRAGMA foreign_keys = ON;

-- ───────── Household & people ─────────
CREATE TABLE households (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  cook_nights   INTEGER NOT NULL DEFAULT 5 CHECK (cook_nights BETWEEN 4 AND 6),
  cook_twice    INTEGER NOT NULL DEFAULT 2,
  prep_day      INTEGER NOT NULL DEFAULT 0,          -- 0 = Sunday … 6 = Saturday
  weeknight_max_min INTEGER NOT NULL DEFAULT 30,      -- favorites may exceed it
  no_repeat_weeks   INTEGER NOT NULL DEFAULT 3
);

CREATE TABLE members (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('adult','child')),
  color         TEXT NOT NULL,
  track_numbers INTEGER NOT NULL DEFAULT 1,           -- 0 for Lincoln: no numbers
  show_calories INTEGER NOT NULL DEFAULT 1,
  target_protein_g INTEGER,                           -- NULL until set on Family screen
  target_fiber_g   INTEGER,
  target_kcal      INTEGER
);

-- Who can sign in, mapped from the Cloudflare Access email
CREATE TABLE users (
  email      TEXT PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id)
);

CREATE TABLE member_goals (
  member_id  INTEGER NOT NULL REFERENCES members(id),
  goal       TEXT NOT NULL CHECK (goal IN ('Deficit','Maintenance','Build muscle','More energy','Explorer',
                                           'Gut health','Heart health','Training fuel','Less processed','Growing kid')),
  PRIMARY KEY (member_id, goal)
);

-- Things a person avoids, with an optional standing swap
CREATE TABLE member_avoids (
  member_id  INTEGER NOT NULL REFERENCES members(id),
  tag        TEXT NOT NULL,                           -- matches ingredients.tags
  swap_note  TEXT,                                    -- e.g. 'Violife'
  PRIMARY KEY (member_id, tag)
);

CREATE TABLE safe_foods (
  member_id  INTEGER NOT NULL REFERENCES members(id),
  name       TEXT NOT NULL,
  PRIMARY KEY (member_id, name)
);

-- Backup plates when the main meal flops (rank 1 = first offered)
CREATE TABLE fallbacks (
  member_id  INTEGER NOT NULL REFERENCES members(id),
  name       TEXT NOT NULL,
  rank       INTEGER NOT NULL,
  PRIMARY KEY (member_id, name)
);

-- Default breakfasts / snacks that repeat without planning
CREATE TABLE default_meals (
  id         INTEGER PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id),
  slot       TEXT NOT NULL CHECK (slot IN ('breakfast','lunch','snack')),
  name       TEXT NOT NULL,
  detail     TEXT,
  weekdays_only INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 1               -- 0 = alternate
);

-- ───────── Food & stores ─────────
CREATE TABLE stores (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  name          TEXT NOT NULL
);

CREATE TABLE ingredients (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  fdc_id      INTEGER,                                -- USDA FoodData Central id (macros come from here)
  aisle       TEXT,                                   -- Produce, Protein, Dairy & eggs, Pantry, Frozen
  store_id    INTEGER REFERENCES stores(id),          -- default store
  tags        TEXT NOT NULL DEFAULT '[]'              -- JSON: ["dairy","corn",...]
);

-- ───────── Core 10 + bricks ─────────
CREATE TABLE core_meals (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  slot_no       INTEGER NOT NULL,
  name          TEXT NOT NULL,
  base_method   TEXT,
  minutes       INTEGER,
  favorite      INTEGER NOT NULL DEFAULT 0,           -- allowed past weeknight_max_min
  good_cook_twice INTEGER NOT NULL DEFAULT 0
);

-- A brick: a swappable protein / veg / flavor kit / carb
CREATE TABLE bricks (
  id     INTEGER PRIMARY KEY,
  kind   TEXT NOT NULL CHECK (kind IN ('protein','veg','flavor','carb')),
  name   TEXT NOT NULL,
  UNIQUE (kind, name)
);

CREATE TABLE core_meal_bricks (
  core_meal_id INTEGER NOT NULL REFERENCES core_meals(id),
  brick_id     INTEGER NOT NULL REFERENCES bricks(id),
  PRIMARY KEY (core_meal_id, brick_id)
);

CREATE TABLE brick_ingredients (
  brick_id      INTEGER NOT NULL REFERENCES bricks(id),
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  qty           REAL NOT NULL,                        -- per 3-plate batch
  unit          TEXT NOT NULL,
  PRIMARY KEY (brick_id, ingredient_id)
);

-- A remix = core meal + one brick of each kind
CREATE TABLE remixes (
  id            INTEGER PRIMARY KEY,
  core_meal_id  INTEGER NOT NULL REFERENCES core_meals(id),
  protein_id    INTEGER REFERENCES bricks(id),
  veg_id        INTEGER REFERENCES bricks(id),
  flavor_id     INTEGER REFERENCES bricks(id),
  carb_id       INTEGER REFERENCES bricks(id),
  title         TEXT,
  steps         TEXT,                                 -- JSON [{title,text,timer_min,callouts:{member_id:text}}]
  source        TEXT NOT NULL DEFAULT 'mine' CHECK (source IN ('mine','import','ai')),
  status        TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('draft','approved','retired')),
  last_made     TEXT                                  -- ISO date
);

-- ───────── Plan ─────────
CREATE TABLE plan_days (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  date          TEXT NOT NULL,                        -- ISO date
  kind          TEXT NOT NULL CHECK (kind IN ('cook','leftover','out','free')),
  remix_id      INTEGER REFERENCES remixes(id),
  cook_twice    INTEGER NOT NULL DEFAULT 0,
  leftover_of   INTEGER REFERENCES plan_days(id),
  UNIQUE (household_id, date)
);

-- Each person's plate for a planned dinner
CREATE TABLE plates (
  plan_day_id  INTEGER NOT NULL REFERENCES plan_days(id),
  member_id    INTEGER NOT NULL REFERENCES members(id),
  portion      REAL NOT NULL DEFAULT 1.0,             -- scales protein/carb to targets
  note         TEXT,                                  -- 'lettuce cups', 'pineapple chicken'
  PRIMARY KEY (plan_day_id, member_id)
);

-- Sunday prep: tasks generated from the coming week
CREATE TABLE prep_tasks (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  week_of       TEXT NOT NULL,
  task          TEXT NOT NULL,                        -- 'Roast 2 chickens', 'Cube kabocha'
  for_day       TEXT,
  done          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE school_lunch (
  member_id  INTEGER NOT NULL REFERENCES members(id),
  date       TEXT NOT NULL,
  item       TEXT NOT NULL,
  PRIMARY KEY (member_id, date)
);

-- ───────── Pantry & shopping ─────────
CREATE TABLE pantry (
  household_id  INTEGER NOT NULL REFERENCES households(id),
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  status        TEXT NOT NULL CHECK (status IN ('have','low','out')),
  use_soon      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (household_id, ingredient_id)
);

CREATE TABLE shopping_items (
  id            INTEGER PRIMARY KEY,
  household_id  INTEGER NOT NULL REFERENCES households(id),
  ingredient_id INTEGER REFERENCES ingredients(id),
  free_text     TEXT,                                 -- for one-offs
  qty           REAL,
  unit          TEXT,
  store_id      INTEGER REFERENCES stores(id),
  reason        TEXT,                                 -- 'Tacos', 'Pantry: out'
  checked       INTEGER NOT NULL DEFAULT 0,
  week_of       TEXT NOT NULL
);

-- ───────── Tracking ─────────
CREATE TABLE food_log (
  id         INTEGER PRIMARY KEY,
  member_id  INTEGER NOT NULL REFERENCES members(id),
  date       TEXT NOT NULL,
  slot       TEXT NOT NULL CHECK (slot IN ('breakfast','lunch','snack','dinner')),
  item       TEXT NOT NULL,
  protein_g  REAL, fiber_g REAL, kcal REAL,           -- computed from USDA data, never AI-estimated
  source     TEXT NOT NULL DEFAULT 'plan' CHECK (source IN ('plan','default','swap','school'))
);

CREATE TABLE ratings (
  remix_id   INTEGER NOT NULL REFERENCES remixes(id),
  member_id  INTEGER NOT NULL REFERENCES members(id),
  date       TEXT NOT NULL,
  thumbs     INTEGER CHECK (thumbs IN (-1, 1)),
  ate_it     INTEGER,                                 -- Lincoln's big-win button
  PRIMARY KEY (remix_id, member_id, date)
);

CREATE INDEX idx_plan_date ON plan_days(household_id, date);
CREATE INDEX idx_log_member_date ON food_log(member_id, date);
CREATE INDEX idx_shop_week ON shopping_items(household_id, week_of);

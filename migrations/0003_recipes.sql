-- Recipes: each core meal is an ordered method with slots for its swaps,
-- and each swap (brick) knows how to cook itself. Together they make a
-- recipe for any remix. remixes.steps (from 0001) holds your own version.

CREATE TABLE core_meal_steps (
  core_meal_id INTEGER NOT NULL REFERENCES core_meals(id),
  seq          INTEGER NOT NULL,
  brick_kind   TEXT CHECK (brick_kind IN ('protein','veg','flavor','carb')),  -- slot for that swap's step
  title        TEXT,                                                        -- for plain text steps
  text         TEXT,
  timer_min    INTEGER,
  PRIMARY KEY (core_meal_id, seq)
);

-- How to cook one swap. core_meal_id 0 = any meal; a specific id overrides it
-- (ground beef browned for tacos, but formed into patties for burgers).
CREATE TABLE brick_steps (
  brick_id     INTEGER NOT NULL REFERENCES bricks(id),
  core_meal_id INTEGER NOT NULL DEFAULT 0,
  title        TEXT NOT NULL,
  text         TEXT NOT NULL,
  timer_min    INTEGER,
  PRIMARY KEY (brick_id, core_meal_id)
);

-- Meal library: personal meals (breakfast, lunch, snacks) and a shopping list
-- that knows who each item is for and which recipes need it.

-- Each person's own meals. usual = repeats without planning; others are ideas.
CREATE TABLE personal_meals (
  id          INTEGER PRIMARY KEY,
  member_id   INTEGER NOT NULL REFERENCES members(id),
  slot        TEXT NOT NULL CHECK (slot IN ('breakfast','lunch','snack')),
  name        TEXT NOT NULL,
  note        TEXT,
  usual       INTEGER NOT NULL DEFAULT 0,
  days        TEXT NOT NULL DEFAULT 'daily' CHECK (days IN ('daily','weekdays','weekends')),
  tags        TEXT NOT NULL DEFAULT '[]',   -- JSON: ["Prep Sunday","Dairy-free",...]
  shop        INTEGER NOT NULL DEFAULT 1    -- 0 = ideas only (e.g. school lunch, Courtney's packed lunch)
);

CREATE TABLE personal_meal_ingredients (
  personal_meal_id INTEGER NOT NULL REFERENCES personal_meals(id),
  ingredient_id    INTEGER NOT NULL REFERENCES ingredients(id),
  qty              REAL NOT NULL,          -- per serving
  unit             TEXT NOT NULL,
  PRIMARY KEY (personal_meal_id, ingredient_id)
);

-- Ideas someone added for a given week
CREATE TABLE personal_picks (
  member_id        INTEGER NOT NULL REFERENCES members(id),
  week_of          TEXT NOT NULL,          -- the Sunday
  personal_meal_id INTEGER NOT NULL REFERENCES personal_meals(id),
  PRIMARY KEY (member_id, week_of, personal_meal_id)
);

-- Shopping list rows now carry who and what they are for
ALTER TABLE shopping_items ADD COLUMN people  TEXT NOT NULL DEFAULT '[]';   -- JSON member ids
ALTER TABLE shopping_items ADD COLUMN recipes TEXT NOT NULL DEFAULT '[]';   -- JSON names
ALTER TABLE shopping_items ADD COLUMN source  TEXT NOT NULL DEFAULT 'plan' CHECK (source IN ('plan','extra'));

CREATE INDEX idx_personal_member ON personal_meals(member_id);

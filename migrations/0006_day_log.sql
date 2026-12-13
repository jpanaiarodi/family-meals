-- What actually happened, on top of the plan: a meal swapped for another,
-- a meal skipped, or something extra. Numbers still come from USDA data.
CREATE TABLE day_log (
  id               INTEGER PRIMARY KEY,
  member_id        INTEGER NOT NULL REFERENCES members(id),
  date             TEXT NOT NULL,
  slot             TEXT NOT NULL CHECK (slot IN ('breakfast','lunch','snack','dinner')),
  action           TEXT NOT NULL CHECK (action IN ('swap','skip','extra')),
  personal_meal_id INTEGER REFERENCES personal_meals(id),  -- one serving of one of their meals
  ingredient_id    INTEGER REFERENCES ingredients(id),     -- or an amount of one ingredient
  qty              REAL,
  unit             TEXT,
  note             TEXT,                                   -- free text when it isn't either (not counted)
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_day_log ON day_log(member_id, date);

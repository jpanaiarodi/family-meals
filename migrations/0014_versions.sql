-- Named versions of a dinner (Soups → Chili, Chicken noodle, Lentil):
-- a remix with a name, its own recipe link, any of the dinner's swaps, and its own ingredients.
ALTER TABLE remixes ADD COLUMN named INTEGER NOT NULL DEFAULT 0;
ALTER TABLE core_meals ADD COLUMN versions_only INTEGER NOT NULL DEFAULT 0; -- the planner picks only your named versions
CREATE TABLE remix_ingredients (
  remix_id      INTEGER NOT NULL REFERENCES remixes(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  qty           REAL NOT NULL,
  unit          TEXT NOT NULL,
  PRIMARY KEY (remix_id, ingredient_id)
);
CREATE INDEX remix_ingredients_food ON remix_ingredients(ingredient_id);

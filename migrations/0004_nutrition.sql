-- Nutrition: each ingredient gets its USDA match, nutrients per 100 g,
-- and how many grams one of its units weighs (1 cup of rice, 1 bag of spinach).

ALTER TABLE ingredients ADD COLUMN fdc_desc   TEXT;                       -- the USDA food it matched, for checking
ALTER TABLE ingredients ADD COLUMN nutrients  TEXT;                       -- JSON per 100 g: {"kcal","protein","fiber","carbs","fat"}
ALTER TABLE ingredients ADD COLUMN unit_grams TEXT NOT NULL DEFAULT '{}'; -- JSON: {"cup": 158, "each": 50, "bag": 142}
ALTER TABLE ingredients ADD COLUMN nutrition_status TEXT NOT NULL DEFAULT 'missing'
  CHECK (nutrition_status IN ('missing','matched','checked','none'));      -- none = no USDA match, counted as 0

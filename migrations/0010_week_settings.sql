-- Week settings: any number of dinners (1–7), and what the other nights are.
-- (households.cook_nights is kept but no longer used: its 4–6 limit can't be widened in place.)
ALTER TABLE households ADD COLUMN dinners_per_week INTEGER NOT NULL DEFAULT 5;
UPDATE households SET dinners_per_week = cook_nights;
ALTER TABLE households ADD COLUMN off_night TEXT NOT NULL DEFAULT 'fend';   -- default for non-cook nights

-- What a non-cook night is: out (eating out), order (ordering in), fridge (fridge clean-out), fend (night off)
ALTER TABLE plan_days ADD COLUMN off_kind TEXT;

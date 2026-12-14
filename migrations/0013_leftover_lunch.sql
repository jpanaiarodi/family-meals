-- A meal can be leftovers from a dinner cooked earlier in the week ("last night's tacos for lunch").
-- That dinner then gets cooked a little bigger (shopping list + recipe amounts).
ALTER TABLE day_log ADD COLUMN leftover_of INTEGER REFERENCES plan_days(id);

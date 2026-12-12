-- Family Meal Planner · starter data
-- Apply after migrations: npx wrangler d1 execute family-meals --file=db/seed.sql [--remote]
-- Minutes on core meals are first guesses: edit them in the app.

INSERT INTO households (id, name, cook_nights, cook_twice, prep_day, weeknight_max_min, no_repeat_weeks)
VALUES (1, 'Our house', 5, 2, 0, 30, 3);

INSERT INTO members (id, household_id, name, kind, color, track_numbers, show_calories) VALUES
  (1, 1, 'Jaime',    'adult', '#2B5DA6', 1, 1),
  (2, 1, 'Courtney', 'adult', '#7B4A9E', 1, 1),
  (3, 1, 'Lincoln',  'child', '#B4531A', 0, 0);

-- Replace with your real sign-in emails (must match Cloudflare Access)
-- INSERT INTO users (email, member_id) VALUES ('[jaime@email]', 1), ('[courtney@email]', 2);

INSERT INTO member_goals VALUES
  (1, 'Build muscle'),
  (2, 'Deficit'),
  (3, 'Explorer'), (3, 'Growing kid');

INSERT INTO member_avoids VALUES
  (2, 'dairy', 'Violife'),
  (2, 'corn',  NULL);

INSERT INTO safe_foods (member_id, name) VALUES
  (3, 'Pineapple chicken tacos'), (3, 'Quesadillas'), (3, 'Medium-boiled eggs'),
  (3, 'Any fruit'), (3, 'Parfaits'), (3, 'Mac n cheese'), (3, 'Salmon'),
  (3, 'Chicken nuggets'), (3, 'Taquitos'), (3, 'Cheese quesadilla'),
  (3, 'Bagel + cream cheese'), (3, 'Fish sticks'), (3, 'Chicken fingers');

INSERT INTO fallbacks VALUES
  (3, 'Parfait', 1), (3, 'Cereal', 2), (3, 'Cheese quesadilla', 3),
  (3, 'Bagel + cream cheese', 4), (3, 'Mac n cheese + fish sticks or chicken fingers', 5);

INSERT INTO default_meals (member_id, slot, name, detail, weekdays_only, is_primary) VALUES
  (1, 'breakfast', 'Kabocha egg scramble', '2 eggs, 1/2 cup egg whites, kabocha, Greek yogurt, hot sauce, avocado sometimes', 0, 1),
  (1, 'breakfast', 'Protein oats', 'Oats + egg whites, berries, peanut butter', 0, 0),
  (1, 'lunch',     'Dinner leftovers', 'Pulled from the cook-twice nights', 1, 1),
  (2, 'breakfast', 'Egg + whites with toast', '1 egg plus egg whites', 0, 1),
  (2, 'breakfast', 'Oatmeal', NULL, 0, 0),
  (2, 'lunch',     'Her own lunch', 'Courtney packs her own: log optional', 1, 1),
  (3, 'breakfast', 'Waffles, fruit + milk', 'Chocolate milk some days', 0, 1),
  (3, 'breakfast', 'Homemade muffin, fruit + milk', NULL, 0, 0),
  (3, 'lunch',     'School hot lunch', 'From the school menu', 1, 1),
  (3, 'snack',     'After-school snack plate', 'Fruit, 1 veg, cheese, a grain (toast or crackers), plus yogurt dip, peanut butter or a homemade muffin', 1, 1);

INSERT INTO stores (id, household_id, name) VALUES
  (1, 1, 'Whole Foods'), (2, 1, 'Giant'), (3, 1, 'Thrive Market');

-- Core 10 (slot 10 left open on purpose)
INSERT INTO core_meals (id, household_id, slot_no, name, minutes, favorite, good_cook_twice) VALUES
  (1, 1, 1, 'Tacos',                          30, 1, 0),
  (2, 1, 2, 'Sushi bowls',                    30, 0, 0),
  (3, 1, 3, 'Salmon or shrimp + air-fried broccoli', 25, 0, 0),
  (4, 1, 4, 'Burgers + sweet potato fries',   35, 1, 0),
  (5, 1, 5, 'Breakfast for dinner',           20, 0, 0),
  (6, 1, 6, 'Tofu grain bowl',                30, 0, 1),
  (7, 1, 7, 'Lentil pasta + chicken meatballs', 40, 1, 1),
  (8, 1, 8, 'Roast chicken + rice + veg',     75, 1, 1),
  (9, 1, 9, 'Quesadilla night',               20, 0, 0);

INSERT INTO bricks (kind, name) VALUES
  ('protein','Ground turkey'), ('protein','Ground beef'), ('protein','Plant-based crumble'),
  ('protein','Shrimp'), ('protein','Salmon'), ('protein','Chicken breast'), ('protein','Chicken thighs'),
  ('protein','Tofu'), ('protein','Eggs'), ('protein','Chicken meatballs'), ('protein','Whole chicken'),
  ('veg','Peppers & onion'), ('veg','Red cabbage slaw'), ('veg','Zucchini & squash'),
  ('veg','Broccoli'), ('veg','Cucumber & carrot'), ('veg','Green beans'), ('veg','Spinach'),
  ('veg','Roasted carrots'), ('veg','Edamame'), ('veg','Side salad'),
  ('flavor','Chipotle lime'), ('flavor','Al pastor'), ('flavor','Korean BBQ'), ('flavor','Teriyaki'),
  ('flavor','Lemon herb'), ('flavor','Garlic parmesan'), ('flavor','Mediterranean'), ('flavor','Classic burger'),
  ('carb','Flour tortillas'), ('carb','Lettuce cups'), ('carb','Rice'), ('carb','Quinoa'),
  ('carb','Red lentil pasta'), ('carb','Toast'), ('carb','Sweet potato fries'), ('carb','Buns');

-- Ingredient tags drive avoids: anything tagged 'corn' or 'dairy' is swapped on Courtney's plate
INSERT INTO ingredients (name, aisle, store_id, tags) VALUES
  ('Corn tortillas',        'Pantry',       2, '["corn"]'),
  ('Shredded cheese',       'Dairy & eggs', 2, '["dairy"]'),
  ('Violife shreds',        'Dairy & eggs', 1, '["dairy-free"]'),
  ('Plain Greek yogurt',    'Dairy & eggs', 2, '["dairy"]'),
  ('Ground turkey',         'Protein',      2, '[]'),
  ('Kabocha squash',        'Produce',      1, '[]'),
  ('Red lentil pasta',      'Pantry',       3, '[]'),
  ('Egg whites',            'Dairy & eggs', 2, '[]');

-- A sample first week (Dec 13–19, 2026) so the planner has something to show
INSERT INTO remixes (id, core_meal_id, protein_id, veg_id, flavor_id, carb_id, title) VALUES
  (1, 8, (SELECT id FROM bricks WHERE name='Whole chicken'), (SELECT id FROM bricks WHERE name='Roasted carrots'), (SELECT id FROM bricks WHERE name='Lemon herb'), (SELECT id FROM bricks WHERE name='Rice'), 'Lemon herb roast chicken + rice'),
  (2, 1, (SELECT id FROM bricks WHERE name='Ground turkey'), (SELECT id FROM bricks WHERE name='Peppers & onion'), (SELECT id FROM bricks WHERE name='Chipotle lime'), (SELECT id FROM bricks WHERE name='Flour tortillas'), 'Chipotle lime turkey tacos'),
  (3, 3, (SELECT id FROM bricks WHERE name='Salmon'), (SELECT id FROM bricks WHERE name='Broccoli'), (SELECT id FROM bricks WHERE name='Teriyaki'), (SELECT id FROM bricks WHERE name='Rice'), 'Teriyaki salmon + broccoli'),
  (4, 7, (SELECT id FROM bricks WHERE name='Chicken meatballs'), (SELECT id FROM bricks WHERE name='Side salad'), (SELECT id FROM bricks WHERE name='Mediterranean'), (SELECT id FROM bricks WHERE name='Red lentil pasta'), 'Lentil pasta + chicken meatballs'),
  (5, 4, (SELECT id FROM bricks WHERE name='Ground beef'), (SELECT id FROM bricks WHERE name='Cucumber & carrot'), (SELECT id FROM bricks WHERE name='Classic burger'), (SELECT id FROM bricks WHERE name='Sweet potato fries'), 'Burgers + sweet potato fries');

INSERT INTO plan_days (id, household_id, date, kind, remix_id, cook_twice, leftover_of) VALUES
  (1, 1, '2026-12-13', 'cook',     1, 1, NULL),
  (2, 1, '2026-12-14', 'cook',     2, 0, NULL),
  (3, 1, '2026-12-15', 'leftover', 1, 0, 1),
  (4, 1, '2026-12-16', 'cook',     3, 0, NULL),
  (5, 1, '2026-12-17', 'cook',     4, 1, NULL),
  (6, 1, '2026-12-18', 'leftover', 4, 0, 5),
  (7, 1, '2026-12-19', 'cook',     5, 0, NULL);

INSERT INTO plates (plan_day_id, member_id, portion, note) VALUES
  (2, 1, 1.5, '3 tortillas, 6 oz turkey, crema'),
  (2, 2, 1.0, 'Lettuce cups, 4 oz turkey, double veg, dairy-free crema'),
  (2, 3, 0.6, 'Pineapple chicken tacos, cheese, fruit'),
  (5, 3, 0.6, 'Mac n cheese + chicken fingers');

-- Package sizes (after migration 0004). Grams per store unit; nutrients come from USDA.
-- npx wrangler d1 execute family-meals --remote --file=db/seed-units.sql

UPDATE ingredients SET unit_grams = '{"bag": 142}' WHERE name = 'Mixed greens';
UPDATE ingredients SET unit_grams = '{"bag": 142}' WHERE name = 'Spinach';
UPDATE ingredients SET unit_grams = '{"bag": 142}' WHERE name = 'Arugula';
UPDATE ingredients SET unit_grams = '{"box": 227}' WHERE name = 'Red lentil pasta';
UPDATE ingredients SET unit_grams = '{"jar": 680}' WHERE name = 'Marinara';
UPDATE ingredients SET unit_grams = '{"can": 113}' WHERE name = 'Tuna';
UPDATE ingredients SET unit_grams = '{"can": 250}' WHERE name = 'White beans';
UPDATE ingredients SET unit_grams = '{"can": 250}' WHERE name = 'Chickpeas';
UPDATE ingredients SET unit_grams = '{"tub": 283}' WHERE name = 'Hummus';
UPDATE ingredients SET unit_grams = '{"pack": 340}' WHERE name = 'Plant-based crumble';
UPDATE ingredients SET unit_grams = '{"block": 397}' WHERE name = 'Tofu';
UPDATE ingredients SET unit_grams = '{"loaf": 567}' WHERE name = 'Whole-grain bread';
UPDATE ingredients SET unit_grams = '{"head": 163}' WHERE name = 'Butter lettuce';
UPDATE ingredients SET unit_grams = '{"head": 908}' WHERE name = 'Red cabbage';
UPDATE ingredients SET unit_grams = '{"head": 588}' WHERE name = 'Broccoli';
UPDATE ingredients SET unit_grams = '{"head": 40}' WHERE name = 'Garlic';
UPDATE ingredients SET unit_grams = '{"pint": 300}' WHERE name = 'Cherry tomatoes';
UPDATE ingredients SET unit_grams = '{"pack": 430}' WHERE name = 'Burger buns';
UPDATE ingredients SET unit_grams = '{"bag": 340}' WHERE name = 'Edamame';
UPDATE ingredients SET unit_grams = '{"box": 200}' WHERE name = 'Crackers';
UPDATE ingredients SET unit_grams = '{"each": 35}' WHERE name = 'Waffles';
UPDATE ingredients SET unit_grams = '{"each": 1400}' WHERE name = 'Whole chicken';
UPDATE ingredients SET unit_grams = '{"each": 45}' WHERE name = 'Flour tortillas';
UPDATE ingredients SET unit_grams = '{"each": 64}' WHERE name = 'Whole-wheat wraps';
UPDATE ingredients SET unit_grams = '{"each": 28}' WHERE name = 'String cheese';
UPDATE ingredients SET unit_grams = '{"each": 1000}' WHERE name = 'Kabocha squash';
UPDATE ingredients SET unit_grams = '{"each": 150}' WHERE name = 'Avocados';

-- Generic snack fruit (see migration 0008)
UPDATE ingredients
   SET fdc_desc = 'Average of apple, banana, berries, orange',
       nutrients = '{"kcal":57,"protein":0.8,"fiber":2.4,"carbs":14.5,"fat":0.3}',
       unit_grams = '{"serving":150,"cup":150,"each":150}',
       nutrition_status = 'checked'
 WHERE name = 'Fruit, your pick';

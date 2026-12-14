-- Smaller base amounts (per dinner for the 3 of you, before any big-batch scaling).
-- Only changes amounts still at the old default, so anything you edited stays.
UPDATE brick_ingredients SET qty = 1.5 WHERE qty = 2 AND unit = 'block'
  AND brick_id = (SELECT id FROM bricks WHERE name = 'Tofu') AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Tofu');
UPDATE brick_ingredients SET qty = 1 WHERE qty = 2 AND unit = 'head'
  AND brick_id = (SELECT id FROM bricks WHERE name = 'Broccoli') AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Broccoli');
UPDATE brick_ingredients SET qty = 1.25 WHERE qty = 2 AND unit = 'cup'
  AND brick_id = (SELECT id FROM bricks WHERE name = 'Rice') AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Rice');
UPDATE brick_ingredients SET qty = 1 WHERE qty = 1.5 AND unit = 'cup'
  AND brick_id = (SELECT id FROM bricks WHERE name = 'Quinoa') AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Quinoa');
UPDATE brick_ingredients SET qty = 3 WHERE qty = 4 AND unit = 'each'
  AND brick_id = (SELECT id FROM bricks WHERE name = 'Sweet potato fries') AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Sweet potatoes');

-- The quinoa step no longer hard-codes 1½ cups (wrong for big batches)
UPDATE brick_steps SET text = 'Rinse. 1 part quinoa to 2 parts water (amount under Ingredients), simmer covered, rest 5 min.'
 WHERE text = 'Rinse. 1½ cups quinoa to 3 cups water, simmer covered, rest 5 min.';

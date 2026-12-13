-- "Fruit" in a snack means whatever fruit you grab, not apples.
-- One serving ≈ 1 medium fruit or 1 cup cut fruit (~150 g); nutrition is an
-- average of apple, banana, berries and orange per 100 g.

-- (On a brand-new database the seed adds it instead, once the stores exist.)
INSERT OR IGNORE INTO ingredients (name, aisle, store_id, tags)
  SELECT 'Fruit, your pick', 'Produce', 2, '[]' WHERE EXISTS (SELECT 1 FROM stores WHERE id = 2);
UPDATE ingredients
   SET fdc_desc = 'Average of apple, banana, berries, orange',
       nutrients = '{"kcal":57,"protein":0.8,"fiber":2.4,"carbs":14.5,"fat":0.3}',
       unit_grams = '{"serving":150,"cup":150,"each":150}',
       nutrition_status = 'checked'
 WHERE name = 'Fruit, your pick';

-- Jaime's eggs + fruit, Lincoln's quesadilla + fruit and snack plate: apples → fruit
UPDATE OR REPLACE personal_meal_ingredients
   SET ingredient_id = (SELECT id FROM ingredients WHERE name = 'Fruit, your pick'),
       unit = 'serving',
       qty = CASE personal_meal_id WHEN 7 THEN 1 ELSE 0.5 END
 WHERE personal_meal_id IN (7, 21, 22)
   AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Apples');

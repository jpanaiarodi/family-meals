-- Giant is the default store for every food for now. Change any food's store
-- from the shopping list (tap the store name) and the app remembers it.
UPDATE ingredients SET store_id = (SELECT id FROM stores WHERE name = 'Giant' ORDER BY id LIMIT 1)
 WHERE EXISTS (SELECT 1 FROM stores WHERE name = 'Giant');
UPDATE shopping_items SET store_id = (SELECT id FROM stores WHERE name = 'Giant' AND stores.household_id = shopping_items.household_id ORDER BY id LIMIT 1);

-- Red lentil pasta: 1 box (8 oz) feeds the 3 of you, not 2
UPDATE brick_ingredients SET qty = 1
 WHERE unit = 'box' AND qty = 2
   AND ingredient_id = (SELECT id FROM ingredients WHERE name = 'Red lentil pasta')
   AND brick_id = (SELECT id FROM bricks WHERE name = 'Red lentil pasta');

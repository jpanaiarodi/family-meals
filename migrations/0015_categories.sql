-- Dinners are now categories (Tacos, Soups…) with named versions under them.
-- Every remix you've had becomes a version you can rename, edit or remove: one per name per category.
UPDATE remixes SET named = 1
 WHERE named = 0 AND status = 'approved' AND title IS NOT NULL AND trim(title) != ''
   AND id IN (SELECT MAX(id) FROM remixes WHERE status = 'approved' AND title IS NOT NULL GROUP BY core_meal_id, lower(title))
   AND NOT EXISTS (SELECT 1 FROM remixes n WHERE n.named = 1 AND n.id != remixes.id AND n.core_meal_id = remixes.core_meal_id AND lower(n.title) = lower(remixes.title));
ALTER TABLE remix_ingredients ADD COLUMN side INTEGER NOT NULL DEFAULT 0; -- a recommended side (salad, cornbread) rather than part of the main dish

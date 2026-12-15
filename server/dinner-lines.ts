/** Every ingredient line of a remix: from its swaps, plus a named version's own ingredients. Use as `JOIN (${DINNER_LINES}) x ON x.remix_id = r.id`. */
export const DINNER_LINES = `SELECT r2.id AS remix_id, bi.brick_id, bi.ingredient_id, bi.qty, bi.unit FROM remixes r2
    JOIN brick_ingredients bi ON bi.brick_id IN (r2.protein_id, r2.veg_id, r2.flavor_id, r2.carb_id)
  UNION ALL SELECT remix_id, -1 AS brick_id, ingredient_id, qty, unit FROM remix_ingredients`;

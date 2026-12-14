-- Links to the recipes you cook from: one for a dinner in general, and/or one for a specific version
ALTER TABLE core_meals ADD COLUMN source_url TEXT;
ALTER TABLE remixes ADD COLUMN source_url TEXT;

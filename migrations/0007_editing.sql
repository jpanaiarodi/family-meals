-- Editing: dinners can leave the rotation, personal meals can be archived
-- (kept so past logs still read right, but no longer offered or planned).
ALTER TABLE core_meals ADD COLUMN active INTEGER NOT NULL DEFAULT 1;
ALTER TABLE personal_meals ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;

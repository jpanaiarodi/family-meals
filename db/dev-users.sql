-- Local development only: lets `wrangler dev` sign you in as Jaime.
INSERT OR REPLACE INTO users (email, member_id) VALUES ('dev@local', 1);

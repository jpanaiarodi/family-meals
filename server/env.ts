import type { SessionUser } from '../shared/types';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ACCESS_TEAM: string;
  ACCESS_AUD: string;
  DEV_EMAIL?: string; // .dev.vars only
  USDA_API_KEY?: string; // secret: npx wrangler secret put USDA_API_KEY
  ANTHROPIC_API_KEY?: string; // secret: npx wrangler secret put ANTHROPIC_API_KEY
  AI_MODEL?: string; // optional override
}

export type Data = { user: SessionUser };

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

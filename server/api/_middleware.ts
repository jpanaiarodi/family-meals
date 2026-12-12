import { createRemoteJWKSet, jwtVerify } from 'jose';
import { json, type Data, type Env } from '../env';
import type { SessionUser } from '../../shared/types';

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

const isLocal = (url: string) => {
  const h = new URL(url).hostname;
  return h === 'localhost' || h === '127.0.0.1';
};

// Who is calling? Cloudflare Access signs every request with a JWT; we verify it
// (so a leaked workers.dev URL can't skip the login) and map the email to a member.
async function emailFrom(request: Request, env: Env): Promise<string | null> {
  if (env.DEV_EMAIL && isLocal(request.url)) return env.DEV_EMAIL;
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return null;
  const issuer = `https://${env.ACCESS_TEAM}.cloudflareaccess.com`;
  jwks ??= createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer, audience: env.ACCESS_AUD });
    return typeof payload.email === 'string' ? payload.email : null;
  } catch {
    return null;
  }
}

export const onRequest: PagesFunction<Env, string, Data> = async (ctx) => {
  try {
    const email = await emailFrom(ctx.request, ctx.env);
    if (!email) return json({ error: 'Not signed in' }, 401);

    const user = await ctx.env.DB.prepare(
      `SELECT u.email, m.id AS member_id, m.name, m.household_id
         FROM users u JOIN members m ON m.id = u.member_id
        WHERE lower(u.email) = lower(?)`,
    ).bind(email).first<SessionUser>();
    if (!user) return json({ error: `${email} isn't part of this household yet` }, 403);

    ctx.data.user = user;
    return await ctx.next();
  } catch (err) {
    console.error(err);
    return json({ error: 'Something went wrong' }, 500);
  }
};

// Token storage. The long-lived Instagram token is refreshed by the daily cron
// and saved in Upstash Redis (free tier, one click from the Vercel Marketplace).
// The first token comes from the IG_ACCESS_TOKEN environment variable.

const REDIS_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'ig:token';

export const hasStore = Boolean(REDIS_URL && REDIS_TOKEN);

export async function redis(...command) {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const data = await res.json();
  if (data.error) throw new Error(`Redis: ${data.error}`);
  return data.result;
}

// Returns { token, seed, refreshedAt, expiresAt } or null.
// If you paste a brand-new token into IG_ACCESS_TOKEN, it wins over the stored one.
export async function getToken() {
  const seed = process.env.IG_ACCESS_TOKEN || null;
  if (hasStore) {
    const raw = await redis('GET', KEY);
    if (raw) {
      const stored = JSON.parse(raw);
      if (!seed || stored.seed === seed) return stored;
    }
  }
  return seed ? { token: seed, seed, refreshedAt: 0, expiresAt: 0 } : null;
}

export async function saveToken(record) {
  if (!hasStore) throw new Error('No Redis store connected, so the refreshed token cannot be saved.');
  await redis('SET', KEY, JSON.stringify(record));
}

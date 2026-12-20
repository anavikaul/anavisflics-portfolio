// GET /api/refresh-token : run daily by Vercel Cron (see vercel.json).
// Long-lived tokens last 60 days. We refresh about weekly, so the token never expires.
import { getToken, saveToken, hasStore } from './_store.js';

const DAY = 24 * 60 * 60 * 1000;

export default async function handler(req, res) {
  // Vercel sends "Authorization: Bearer <CRON_SECRET>" on cron calls when CRON_SECRET is set.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const rec = await getToken();
    if (!rec) return res.status(500).json({ error: 'IG_ACCESS_TOKEN is not set.' });

    if (!rec.token.startsWith('IG')) {
      return res.status(200).json({ refreshed: false, note: 'System-user token from Unified login never expires. Nothing to refresh.' });
    }

    if (!hasStore) return res.status(500).json({ error: 'Connect an Upstash Redis store so refreshed tokens can be saved.' });

    const force = 'force' in (req.query || {});
    const age = Date.now() - (rec.refreshedAt || 0);
    if (!force && rec.refreshedAt && age < 6 * DAY) {
      return res.status(200).json({ refreshed: false, expiresAt: new Date(rec.expiresAt).toISOString() });
    }

    const url = `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(rec.token)}`;
    const data = await (await fetch(url)).json();
    if (data.error) throw new Error(data.error.message);

    const now = Date.now();
    await saveToken({ token: data.access_token, seed: rec.seed, refreshedAt: now, expiresAt: now + data.expires_in * 1000 });
    res.status(200).json({ refreshed: true, expiresAt: new Date(now + data.expires_in * 1000).toISOString() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// Private inbox for Anavi: enquiries plus guestbook moderation. Needs the ADMIN_KEY env var.
import { redis, hasStore, readJson, isAdmin, listJson, takeById, send } from './_util.js';

export default async function handler(req, res) {
  if (!isAdmin(req)) return send(res, 401, { error: 'Wrong key.' });
  if (!hasStore) return send(res, 503, { error: 'Connect Upstash Redis in Vercel first.' });
  if (req.method === 'GET') {
    const [inbox, pending, approved] = await Promise.all([listJson('contact:inbox', 200), listJson('gb:pending', 200), listJson('gb:approved', 200)]);
    return send(res, 200, { inbox, pending, approved });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only' });
  const { action, id } = await readJson(req);
  if (action === 'approve') { const n = await takeById('gb:pending', id); if (n) await redis('LPUSH', 'gb:approved', JSON.stringify(n)); }
  else if (action === 'reject') await takeById('gb:pending', id);
  else if (action === 'unpublish') await takeById('gb:approved', id);
  else if (action === 'deleteMsg') await takeById('contact:inbox', id);
  else return send(res, 400, { error: 'Unknown action' });
  return send(res, 200, { ok: true });
}

// The darkroom wall. GET returns approved notes; POST adds a note to the pending pile,
// which only shows on the site once it is approved in /admin.
import { redis, hasStore, readJson, clean, looksLikeBot, rateLimited, uid, send, listJson , cors } from './_util.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (!hasStore) return send(res, 503, { error: 'The guestbook is not switched on yet.', notes: [] });
  if (req.method === 'GET') {
    const notes = (await listJson('gb:approved', 120)).map(({ id, at, name, place, note }) => ({ id, at, name, place, note }));
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=600');
    res.setHeader('Content-Type', 'application/json');
    return res.status(200).send(JSON.stringify({ notes }));
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only' });
  const b = await readJson(req);
  if (looksLikeBot(b)) return send(res, 200, { ok: true });
  const n = { id: uid(), at: new Date().toISOString(), name: clean(b.name, 40), place: clean(b.place, 40), note: clean(b.note, 280) };
  if (!n.name || n.note.length < 2) return send(res, 400, { error: 'Please add your name and a note.' });
  if (/https?:|www\.|\.(com|net|ru|xyz)\b/i.test(n.note + n.name + n.place)) return send(res, 400, { error: 'Links are not allowed on the wall.' });
  if (await rateLimited(req, 'gb', 2)) return send(res, 429, { error: 'You have pinned enough notes for now. Try again later.' });
  await redis('LPUSH', 'gb:pending', JSON.stringify(n));
  await redis('LTRIM', 'gb:pending', 0, 499);
  return send(res, 200, { ok: true });
}

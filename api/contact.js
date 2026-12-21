// Prints and shoot enquiries. Saved to Redis for the private /admin inbox,
// and optionally emailed if RESEND_API_KEY and NOTIFY_EMAIL are set (the address stays server-side).
import { redis, hasStore, readJson, clean, looksLikeBot, rateLimited, uid, send , cors } from './_util.js';

const KINDS = { prints: 'Prints', shoot: 'Book a shoot', other: 'Something else' };

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  if (!hasStore) return send(res, 503, { error: 'The form is not switched on yet.' });
  const b = await readJson(req);
  if (looksLikeBot(b)) return send(res, 200, { ok: true });
  const msg = {
    id: uid(), at: new Date().toISOString(),
    name: clean(b.name, 80), email: clean(b.email, 120), kind: KINDS[b.kind] ? b.kind : 'other',
    message: clean(b.message, 2000),
  };
  if (!msg.name || !msg.message) return send(res, 400, { error: 'Please add your name and a message.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(msg.email)) return send(res, 400, { error: 'Please check your email address.' });
  if (await rateLimited(req, 'contact', 3)) return send(res, 429, { error: 'Too many messages. Please try again later.' });
  await redis('LPUSH', 'contact:inbox', JSON.stringify(msg));
  await redis('LTRIM', 'contact:inbox', 0, 499);

  const key = process.env.RESEND_API_KEY, to = process.env.NOTIFY_EMAIL;
  if (key && to) {
    try {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.NOTIFY_FROM || 'Portfolio <onboarding@resend.dev>', to: [to], reply_to: msg.email,
          subject: `${KINDS[msg.kind]} enquiry from ${msg.name}`,
          text: `${msg.name} <${msg.email}>\n${KINDS[msg.kind]}\n\n${msg.message}`,
        }),
      });
    } catch {}
  }
  return send(res, 200, { ok: true });
}

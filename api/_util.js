// Shared helpers for the contact form, guestbook and admin endpoints.
import { redis, hasStore } from './_store.js';
import { timingSafeEqual, randomUUID } from 'node:crypto';

export { redis, hasStore };
export const uid = () => randomUUID().slice(0, 12);

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 20000) break; }
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

export const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

// Basic spam checks: a hidden honeypot field must stay empty, and the form must have been open for at least 3 seconds.
export function looksLikeBot(body) {
  if (clean(body.website, 200)) return true;
  const t = Number(body.t);
  return !t || Date.now() - t < 3000;
}

// At most `max` submissions per IP address per hour.
export async function rateLimited(req, bucket, max) {
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  const key = `rl:${bucket}:${ip}`;
  const n = await redis('INCR', key);
  if (n === 1) await redis('EXPIRE', key, 3600);
  return n > max;
}

export function isAdmin(req) {
  const want = process.env.ADMIN_KEY || '';
  const got = String(req.headers['x-admin-key'] || '');
  if (want.length < 12 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function listJson(key, n = 200) {
  const rows = (await redis('LRANGE', key, 0, n - 1)) || [];
  return rows.map((r) => { try { return JSON.parse(r); } catch { return null; } }).filter(Boolean);
}

// Remove the entry with this id from a list; returns the entry or null.
export async function takeById(key, id) {
  const rows = (await redis('LRANGE', key, 0, 999)) || [];
  for (const r of rows) {
    let o; try { o = JSON.parse(r); } catch { continue; }
    if (o.id === id) { await redis('LREM', key, 1, r); return o; }
  }
  return null;
}

// anavikaul.com shows this site under /photography and calls these APIs from there.
// Public reads (feed, approved guestbook notes) are open to any origin; form posts only from these sites.
const ORIGINS = new Set([
  'https://anavikaul.com', 'https://www.anavikaul.com',
  'http://localhost:8000', 'http://127.0.0.1:8000',
]);

// Sets CORS headers. Returns true when it has answered a preflight request, so the handler can stop.
export function cors(req, res) {
  const origin = String(req.headers.origin || '');
  if (req.method === 'GET') res.setHeader('Access-Control-Allow-Origin', '*');
  else if (ORIGINS.has(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
    return true;
  }
  return false;
}

export function send(res, status, data) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(data));
}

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

export function send(res, status, data) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).send(JSON.stringify(data));
}

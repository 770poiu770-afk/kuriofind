import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { q, one } from './db.js';
import { log } from './lib/core.js';

const COOKIE = 'kf_session';
const attempts = new Map();

export async function hasUser() { return !!(await one('SELECT 1 FROM users LIMIT 1')); }

export async function setupFirstUser(email, password) {
  if (await hasUser()) throw new Error('כבר הוגדר משתמש מנהל');
  if (!email || !password || password.length < 12) throw new Error('סיסמה חייבת להכיל לפחות 12 תווים');
  await q('INSERT INTO users(email,password_hash) VALUES ($1,$2)', [email.toLowerCase().trim(), await bcrypt.hash(password, 12)]);
  await log('security', 'admin_created', `נוצר משתמש מנהל ${email}`, {}, 'audit');
}

export async function login(c, email, password) {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0] || 'local';
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60000) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 8) throw new Error('יותר מדי ניסיונות. נסה שוב בעוד 15 דקות.');
  const u = await one('SELECT * FROM users WHERE email=$1', [String(email || '').toLowerCase().trim()]);
  if (!u || !(await bcrypt.compare(password || '', u.password_hash))) { a.n++; attempts.set(ip, a); await log('security', 'login_failed', 'ניסיון התחברות כושל', { email }, 'warn'); throw new Error('אימייל או סיסמה שגויים'); }
  attempts.delete(ip);
  const sid = crypto.randomBytes(32).toString('hex');
  await q(`INSERT INTO sessions(id,user_id,expires_at) VALUES ($1,$2,now() + interval '14 days')`, [sid, u.id]);
  await q('UPDATE users SET last_login=now() WHERE id=$1', [u.id]);
  setCookie(c, COOKIE, sid, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'Lax', path: '/', maxAge: 14 * 86400 });
  await log('security', 'login', `התחברות: ${u.email}`, {}, 'audit');
}

export async function logout(c) {
  const sid = getCookie(c, COOKIE);
  if (sid) await q('DELETE FROM sessions WHERE id=$1', [sid]);
  deleteCookie(c, COOKIE, { path: '/' });
}

export async function requireAuth(c, next) {
  const sid = getCookie(c, COOKIE);
  const s = sid && await one('SELECT s.*, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=$1 AND s.expires_at > now()', [sid]);
  if (!s) return c.json({ error: 'unauthorized' }, 401);
  // CSRF: state-changing requests must come from our own origin.
  if (!['GET', 'HEAD'].includes(c.req.method)) {
    const origin = c.req.header('origin');
    const host = c.req.header('x-forwarded-host') || c.req.header('host');
    if (origin && new URL(origin).host !== host) return c.json({ error: 'bad origin' }, 403);
  }
  c.set('user', { id: s.user_id, email: s.email });
  await next();
}

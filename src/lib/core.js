// Shared infrastructure: secrets encryption, activity log with redaction, notifications,
// emergency stop, resilient HTTP.
import crypto from 'node:crypto';
import { q, one, getSetting } from '../db.js';

// ---------- Secrets (AES-256-GCM) ----------
function masterKey() {
  const k = process.env.MASTER_KEY;
  if (!k || k.length < 32) throw new Error('MASTER_KEY env var missing or too short (min 32 chars)');
  return crypto.createHash('sha256').update(k).digest();
}
export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', masterKey(), iv);
  const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join('.');
}
export function decrypt(token) {
  const [iv, tag, ct] = token.split('.').map(s => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', masterKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}
export async function setSecret(name, value, meta = {}) {
  await q(`INSERT INTO secrets(name,ciphertext,meta,updated_at) VALUES ($1,$2,$3,now())
           ON CONFLICT (name) DO UPDATE SET ciphertext=EXCLUDED.ciphertext, meta=EXCLUDED.meta, updated_at=now()`,
  [name, encrypt(typeof value === 'string' ? value : JSON.stringify(value)), JSON.stringify(meta)]);
  await log('security', 'secret_set', `סוד עודכן: ${name}`, { name }, 'audit');
}
export async function getSecret(name, { json = false } = {}) {
  const r = await one('SELECT ciphertext FROM secrets WHERE name=$1', [name]);
  if (!r) return null;
  const v = decrypt(r.ciphertext);
  return json ? JSON.parse(v) : v;
}
export async function deleteSecret(name) {
  await q('DELETE FROM secrets WHERE name=$1', [name]);
  await log('security', 'secret_deleted', `סוד נמחק: ${name}`, { name }, 'audit');
}

// ---------- Redaction: never write tokens/keys/passwords to logs ----------
const SECRET_KEYS = /(pass(word)?|secret|token|api[_-]?key|authorization|cookie|client_secret|refresh|access_token|bearer)/i;
export function redact(v, depth = 0) {
  if (depth > 6 || v == null) return v;
  if (typeof v === 'string') {
    return v
      .replace(/(Bearer\s+)[A-Za-z0-9._\-]+/g, '$1[REDACTED]')
      .replace(/((?:access_token|refresh_token|client_secret|api_key|key|token)=)[^&\s"]+/gi, '$1[REDACTED]');
  }
  if (Array.isArray(v)) return v.map(x => redact(x, depth + 1));
  if (typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = SECRET_KEYS.test(k) ? '[REDACTED]' : redact(x, depth + 1);
    return o;
  }
  return v;
}

export async function log(agent, action, message, data = {}, level = 'info') {
  const safe = redact(data);
  const line = `[${agent}] ${action}: ${redact(message || '')}`;
  if (level === 'error') console.error(line); else console.log(line);
  try {
    await q('INSERT INTO activity_log(agent,action,level,message,data) VALUES ($1,$2,$3,$4,$5)', [agent, action, level, redact(message), JSON.stringify(safe)]);
  } catch (e) { console.error('log write failed', e.message); }
}

export async function notify(title, body = '', level = 'info') {
  await q('INSERT INTO notifications(level,title,body) VALUES ($1,$2,$3)', [level, title, redact(body)]);
}

// ---------- Emergency stop ----------
export class StoppedError extends Error { constructor() { super('EMERGENCY_STOP active'); this.code = 'STOPPED'; } }
export async function isStopped() { return (await getSetting('emergency_stop', false)) === true; }
export async function assertRunning() { if (await isStopped()) throw new StoppedError(); }

// ---------- Integration status (the five honest states) ----------
export const INTEGRATION_STATES = ['verified', 'connected_untested', 'awaiting_approval', 'requires_action', 'unavailable'];
export async function recordIntegration(integration, status, detail, evidence = {}) {
  if (!INTEGRATION_STATES.includes(status)) throw new Error('bad integration status ' + status);
  await q('INSERT INTO integration_checks(integration,status,detail,evidence) VALUES ($1,$2,$3,$4)', [integration, status, detail, JSON.stringify(redact(evidence))]);
}

// ---------- HTTP with timeout + retry on transient errors ----------
export class HttpError extends Error {
  constructor(status, body, url) { super(`HTTP ${status} from ${new URL(url).host}`); this.status = status; this.body = body; }
}
export async function http(url, { method = 'GET', headers = {}, body, json, timeout = 20000, retries = 2, redirect = 'follow', raw = false } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, {
        method, redirect, signal: ctl.signal,
        headers: { 'user-agent': 'KuriofindBot/1.0 (+https://kuriofind.com)', ...(json ? { 'content-type': 'application/json' } : {}), ...headers },
        body: json ? JSON.stringify(json) : body,
      });
      clearTimeout(t);
      if (raw) return res;
      const text = await res.text();
      let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (res.status >= 500 || res.status === 429) { lastErr = new HttpError(res.status, data, url); }
      else if (!res.ok) throw new HttpError(res.status, data, url);
      else return data;
    } catch (e) {
      clearTimeout(t);
      if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
      lastErr = e;
    }
    if (attempt < retries) await new Promise(r => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastErr;
}

export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'item';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const publicBaseUrl = () => (process.env.PUBLIC_BASE_URL || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : 'http://localhost:3000')).replace(/\/$/, '');

// Affiliate link management: structural validation, live redirect testing, click-tracking redirects.
// Rules: we never append or invent tracking parameters; an ad can only be published with a VERIFIED link.
import crypto from 'node:crypto';
import { q, one, many } from '../db.js';
import { log, notify, slugify } from '../lib/core.js';

const NETWORK_PATTERNS = {
  amazon_us: { hosts: [/(^|\.)amazon\.(com|co\.uk|de|fr|it|es|ca|com\.au|nl|se|pl|ae|sa|in|co\.jp|com\.br|com\.mx|sg|com\.tr|eg)$/, /^amzn\.to$/, /^amzn\.eu$/], needsTag: true },
  awin: { hosts: [/(^|\.)awin1\.com$/, /^tidd\.ly$/] , param: 'awinaffid' },
  cj: { hosts: [/(^|\.)(anrdoezrs\.net|jdoqocy\.com|tkqlhce\.com|dpbolvw\.net|kqzyfj\.com|emjcd\.com|qksrv\.net)$/] },
  impact: { hosts: [/\.(sjv\.io|pxf\.io|ojrq\.net|evyy\.net|9zpg\.net|xpgm\.net|ztk5\.net|vxv4\.net|mvyi\.net|r2fb\.net|kxqn\.net|i\d+\.net)$/, /./], weak: true },
  aliexpress: { hosts: [/^s\.click\.aliexpress\.com$/, /(^|\.)aliexpress\.(com|us)$/], needsAff: true },
  ebay: { hosts: [/(^|\.)ebay\.(com|co\.uk|de|fr|it|es|ca|com\.au|at|ch|ie|nl|be|pl)$/, /^ebay\.us$/] },
  clickbank: { hosts: [/(^|\.)hop\.clickbank\.net$/] },
  rakuten: { hosts: [/^click\.linksynergy\.com$/] },
  flexoffers: { hosts: [/(^|\.)flexlinkspro\.com$/, /(^|\.)flexlinks\.com$/] },
  admitad: { hosts: [/(^|\.)admitad\.com$/, /(^|\.)ad\.admitad\.com$/, /(^|\.)alitems\.(com|site)$/, /(^|\.)aliclick\.pro$/, /(^|\.)fas\.st$/] },
  partnerstack: { hosts: [/./], weak: true },
  direct: { hosts: [/./], weak: true },
};

export const ACTIVE_NETWORK = ['approved', 'active_under_review'];

// Pure structural check (unit-tested). Returns {ok, problems[]}.
export function structuralCheck(url, networkId, network = {}) {
  const problems = [];
  let u;
  try { u = new URL(url); } catch { return { ok: false, problems: ['כתובת לא תקינה'] }; }
  if (u.protocol !== 'https:') problems.push('הקישור חייב להיות https');
  const pat = NETWORK_PATTERNS[networkId];
  if (!pat) problems.push('רשת אפיליאייט לא מוכרת');
  else if (!pat.hosts.some(h => h.test(u.hostname))) problems.push(`הדומיין ${u.hostname} לא תואם לרשת ${networkId}`);
  if (networkId === 'amazon_us' && !/^amzn\./.test(u.hostname)) {
    const tag = u.searchParams.get('tag');
    if (!network.tracking_tag) problems.push('לא הוגדר Tracking ID של אמזון בעמוד רשתות שותפים — אי אפשר לאמת שהקישור שלך');
    if (!tag) problems.push('חסר פרמטר tag של אמזון — זה לא קישור אפיליאייט');
    else if (network.tracking_tag && tag !== network.tracking_tag) problems.push(`ה-tag בקישור (${tag}) שונה מה-Tracking ID המאושר שלך (${network.tracking_tag})`);
  }
  if (networkId === 'awin' && /awin1\.com$/.test(u.hostname)) {
    const aff = u.searchParams.get('awinaffid');
    if (!network.publisher_id) problems.push('לא הוגדר Publisher ID של Awin');
    if (!aff) problems.push('חסר awinaffid');
    else if (network.publisher_id && aff !== String(network.publisher_id)) problems.push('awinaffid לא תואם למזהה המפרסם שלך');
  }
  if (networkId === 'ebay' && /ebay\./.test(u.hostname) && u.hostname !== 'ebay.us') {
    const camp = u.searchParams.get('campid');
    if (!camp) problems.push('קישור eBay בלי campid — זה לא קישור שותפים');
    else if (network.publisher_id && camp !== String(network.publisher_id)) problems.push('ה-campid בקישור שונה מה-Campaign ID שלך');
  }
  if (networkId === 'aliexpress' && u.hostname !== 's.click.aliexpress.com' && /aliexpress\.(com|us)$/.test(u.hostname) && !u.searchParams.get('aff_fcid') && !u.searchParams.get('aff_platform')) {
    problems.push('קישור AliExpress רגיל ללא פרמטרי שותפים — יש להשתמש בקישור מ-Portals (s.click.aliexpress.com)');
  }
  return { ok: problems.length === 0, problems };
}

// Follow redirects manually so we can record and inspect the chain.
export async function liveCheck(url, { maxHops = 10, timeout = 15000 } = {}) {
  const chain = [];
  let cur = url;
  for (let i = 0; i < maxHops; i++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    let res;
    try {
      res = await fetch(cur, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; KuriofindLinkCheck/1.0)', accept: 'text/html' } });
    } catch (e) { clearTimeout(t); chain.push({ url: cur, error: e.name === 'AbortError' ? 'timeout' : e.message }); return { reachable: false, chain }; }
    clearTimeout(t);
    chain.push({ url: cur, status: res.status });
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) { cur = new URL(loc, cur).toString(); continue; }
    const host = new URL(cur).hostname;
    const botBlocked = (res.status === 503 || res.status === 403 || res.status === 429) && /amazon|aliexpress/.test(host);
    return { reachable: res.status < 400, botBlocked, finalUrl: cur, finalStatus: res.status, finalHost: host, chain };
  }
  return { reachable: false, chain, error: 'too_many_redirects' };
}

export async function checkLink(linkId) {
  const link = await one('SELECT l.*, p.merchant_domain, p.name product_name FROM affiliate_links l LEFT JOIN products p ON p.id=l.product_id WHERE l.id=$1', [linkId]);
  if (!link) throw new Error('link not found');
  const net = await one('SELECT * FROM affiliate_networks WHERE id=$1', [link.network_id]) || {};
  const s = structuralCheck(link.affiliate_url, link.network_id, net);
  const live = await liveCheck(link.affiliate_url);
  const problems = [...s.problems];
  const landsOnMerchant = live.finalHost && link.merchant_domain ? live.finalHost.endsWith(link.merchant_domain.replace(/^www\./, '')) : null;
  if (!live.reachable && !live.botBlocked) problems.push('הקישור לא נגיש (' + (live.finalStatus || live.error || live.chain.at(-1)?.error) + ')');
  if (landsOnMerchant === false) problems.push(`הקישור מגיע ל-${live.finalHost} ולא לדומיין של המוכר (${link.merchant_domain})`);
  if (!ACTIVE_NETWORK.includes(net.status)) problems.push(`החשבון שלך ב-${net.name || link.network_id} עדיין לא פעיל`);

  let status;
  if (problems.length) status = 'invalid';
  else if (live.botBlocked) status = 'unverified'; // structurally valid but merchant blocks automated checks → needs one manual click test
  else status = 'verified';
  const result = { structural: s, live, landsOnMerchant, problems, checkedAt: new Date().toISOString(), method: 'automated' };
  await q('UPDATE affiliate_links SET status=$2, last_check=$3, last_checked=now() WHERE id=$1', [linkId, status, JSON.stringify(result)]);
  await log('affiliate_network', 'link_check', `בדיקת קישור #${linkId} (${link.product_name || ''}): ${status}`, { problems, finalHost: live.finalHost, hops: live.chain.length }, status === 'invalid' ? 'warn' : 'info');
  if (status === 'invalid') {
    // Safety: cancel anything scheduled with this link.
    const c = await q(`UPDATE posts SET status='cancelled', last_error='affiliate link invalid' WHERE link_id=$1 AND status IN ('scheduled','needs_confirmation') RETURNING id`, [linkId]);
    if (c.rowCount) await notify('פרסומים בוטלו — קישור אפיליאייט לא תקין', `קישור #${linkId}: ${problems.join('; ')}`, 'warn');
  }
  return { status, ...result };
}

// User performed a manual click test in their browser and confirmed the tag appears on the merchant page.
export async function confirmLinkManually(linkId, note) {
  const link = await one('SELECT * FROM affiliate_links WHERE id=$1', [linkId]);
  const net = await one('SELECT * FROM affiliate_networks WHERE id=$1', [link.network_id]);
  const s = structuralCheck(link.affiliate_url, link.network_id, net);
  if (!s.ok) throw new Error('לא ניתן לאשר: ' + s.problems.join('; '));
  if (!ACTIVE_NETWORK.includes(net.status)) throw new Error('החשבון בתוכנית עדיין לא פעיל');
  const lc = { ...(link.last_check || {}), manual: { confirmedAt: new Date().toISOString(), note }, method: 'user_manual_click_test' };
  await q(`UPDATE affiliate_links SET status='verified', last_check=$2, last_checked=now() WHERE id=$1`, [linkId, JSON.stringify(lc)]);
  await log('affiliate_network', 'link_manual_confirm', `קישור #${linkId} אושר ידנית על ידי המשתמש`, { note }, 'audit');
}

export async function addLink({ product_id, network_id, affiliate_url, source = 'manual' }) {
  const p = await one('SELECT slug FROM products WHERE id=$1', [product_id]);
  if (!p) throw new Error('מוצר לא נמצא');
  const s = structuralCheck(affiliate_url, network_id, await one('SELECT * FROM affiliate_networks WHERE id=$1', [network_id]) || {});
  const slug = `${slugify(p.slug).slice(0, 40)}-${crypto.randomBytes(3).toString('hex')}`;
  const r = await one(`INSERT INTO affiliate_links(product_id,network_id,slug,affiliate_url,source,status,last_check) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [product_id, network_id, slug, affiliate_url.trim(), source, s.ok ? 'unverified' : 'invalid', JSON.stringify({ structural: s })]);
  await log('affiliate_network', 'link_added', `קישור נוסף למוצר #${product_id}`, { network_id, structural_ok: s.ok }, 'audit');
  return r;
}

export async function bestLinkForProduct(productId) {
  return one(`SELECT * FROM affiliate_links WHERE product_id=$1 AND status='verified' ORDER BY last_checked DESC LIMIT 1`, [productId]);
}

const BOT_UA = /bot|crawl|spider|preview|facebookexternalhit|slurp|bingpreview|whatsapp|telegram|discord|curl|wget|python|headless/i;

// /go/:slug — records the click, then redirects to the approved affiliate URL (only if verified).
export async function handleRedirect(slug, { ip, ua, referrer, country, post, platform }) {
  const link = await one('SELECT * FROM affiliate_links WHERE slug=$1', [slug]);
  if (!link) return { status: 404 };
  if (link.status !== 'verified') {
    await log('affiliate_network', 'redirect_blocked', `הפניה נחסמה — קישור ${slug} במצב ${link.status}`, {}, 'warn');
    return { status: 410, link };
  }
  const salt = process.env.MASTER_KEY || 'salt';
  const ipHash = ip ? crypto.createHash('sha256').update(salt + ip + new Date().toISOString().slice(0, 10)).digest('hex').slice(0, 32) : null;
  await q('INSERT INTO clicks(link_id,post_id,platform,ip_hash,ua,referrer,country,is_bot) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
    [link.id, post ? parseInt(post, 10) || null : null, platform || null, ipHash, (ua || '').slice(0, 300), (referrer || '').slice(0, 300), country || null, BOT_UA.test(ua || '')]);
  return { status: 302, location: link.affiliate_url };
}

export async function clickStats({ days = 30 } = {}) {
  return many(`SELECT date_trunc('day', created_at) d, count(*) FILTER (WHERE NOT is_bot)::int human, count(*) FILTER (WHERE is_bot)::int bots
               FROM clicks WHERE created_at > now() - ($1 || ' days')::interval GROUP BY 1 ORDER BY 1`, [String(days)]);
}

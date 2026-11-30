// Affiliate Opportunity Engine: scores product × program and explains why.
// Only real data: price/commission from the network API or the user's program terms; demand from trend signals.
import { q, one, many } from '../db.js';
import { log, slugify, assertRunning } from '../lib/core.js';
import { byId } from '../networks/catalog.js';
import { ADAPTERS, detectNetwork, NotConfigured } from '../networks/adapters.js';
import { addLink, checkLink, ACTIVE_NETWORK } from './links.js';
import { scoreProduct } from './discovery.js';
import crypto from 'node:crypto';

export const OPP_WEIGHTS = { expected_commission: 0.25, demand: 0.2, conversion: 0.15, merchant: 0.1, shipping: 0.1, audience: 0.1, tracking: 0.1 };
const clamp = x => Math.max(0, Math.min(100, x));

// Pure (unit-tested).
export function computeOpportunity(p, net, catalogEntry, { targetCountries = ['US'] } = {}) {
  const c = {}, why = [], missing = [];
  const rate = p.commission_rate, price = p.price;
  const perSale = p.commission_amount ?? (rate != null && price != null ? price * rate / 100 : null);
  if (perSale != null) {
    c.expected_commission = clamp(Math.log10(1 + perSale) * 55); // $1→17, $5→43, $10→57, $30→82
    why.push(`עמלה צפויה למכירה: $${perSale.toFixed(2)} (${rate ?? '—'}% × $${price ?? '—'}) — מקור: ${p.merchant_data?.commission_source || p.commission_source || 'תנאי התוכנית שהזנת'}`);
  } else missing.push('עמלה/מחיר');
  if (p.viral_score != null) { c.demand = clamp(p.viral_score); why.push(`ביקוש/מגמה: ציון ויראליות ${p.viral_score} (ביטחון ${p.score_confidence ?? '—'}%)`); } else missing.push('נתוני ביקוש');
  if (price != null) {
    const base = price >= 10 && price <= 60 ? 85 : price < 10 ? 60 : price <= 150 ? 65 : price <= 400 ? 45 : 30;
    c.conversion = base; why.push(`מחיר $${price}: ${base >= 80 ? 'טווח קנייה אימפולסיבית מוידאו קצר' : base >= 60 ? 'סביר לקנייה מוידאו' : 'מחיר גבוה — המרה נמוכה יותר מוידאו קצר'}`);
  }
  const md = p.merchant_data || {};
  if (md.rating_pct != null) {
    c.merchant = clamp((md.rating_pct - 80) * 5); // 90%→50, 95%→75, 99%→95
    why.push(`מוניטין מוכר: ${md.rating_pct}% חיובי${md.sales_volume != null ? ` · ${md.sales_volume} מכירות אחרונות` : ''}${md.feedback_score != null ? ` · ${md.feedback_score} פידבקים` : ''}`);
  } else missing.push('דירוג מוכר');
  if (Array.isArray(md.ship_to) && md.ship_to.length) {
    const ok = targetCountries.some(t => md.ship_to.some(s => String(s).toUpperCase().includes(t) || /worldwide|global/i.test(s)));
    c.shipping = ok ? (md.ship_days && md.ship_days > 15 ? 55 : 85) : 15;
    why.push(ok ? `נשלח ל-${targetCountries.join(', ')}${md.ship_days ? ` (~${md.ship_days} ימים)` : ''}` : `לא מאושר משלוח ל-${targetCountries.join(', ')}`);
  } else missing.push('זמינות משלוח');
  if (catalogEntry) {
    c.audience = clamp(catalogEntry.fit.international * 20);
    const days = catalogEntry.cookie.days;
    const apiPts = { official_api: 30, documented_format: 15, gated_api: 10, dashboard_only: 10, none: 0 }[catalogEntry.api.link_generation] ?? 0;
    c.tracking = clamp((days == null ? 35 : days >= 30 ? 60 : days >= 7 ? 45 : 25) + apiPts + (net && ACTIVE_NETWORK.includes(net.status) ? 10 : 0));
    why.push(`מעקב: עוגייה ${catalogEntry.cookie.text}; יצירת קישורים: ${catalogEntry.api.link_generation === 'official_api' ? 'API רשמי' : 'ידני'}`);
  }
  if (!net || !ACTIVE_NETWORK.includes(net.status)) why.push('⚠ החשבון בתוכנית עוד לא פעיל — אי אפשר לפרסם עד שיאושר');
  const keys = Object.keys(c); const w = keys.reduce((a, k) => a + OPP_WEIGHTS[k], 0);
  const score = w ? Math.round(keys.reduce((a, k) => a + c[k] * OPP_WEIGHTS[k], 0) / w) : null;
  return { score, confidence: Math.round(w * 100), components: c, why, missing, expected_commission_per_sale: perSale };
}

export async function scoreOpportunity(productId, opts) {
  const p = await one('SELECT * FROM products WHERE id=$1', [productId]);
  const net = p.network_id ? await one('SELECT * FROM affiliate_networks WHERE id=$1', [p.network_id]) : null;
  const r = computeOpportunity(p, net, byId(p.network_id), opts);
  await q('UPDATE products SET opportunity_score=$2, opportunity=$3 WHERE id=$1', [productId, r.score, JSON.stringify(r)]);
  return r;
}

export async function rankOpportunities({ limit = 50 } = {}) {
  const rows = await many(`SELECT p.*, n.name network_name, n.status network_status FROM products p LEFT JOIN affiliate_networks n ON n.id=p.network_id
    WHERE NOT coalesce((p.specs->>'is_product_type')::boolean,false) AND p.status NOT IN ('rejected','unavailable') LIMIT 500`);
  const out = [];
  for (const p of rows) { const r = computeOpportunity(p, { status: p.network_status }, byId(p.network_id)); out.push({ id: p.id, name: p.name, network: p.network_name, network_status: p.network_status, price: p.price, commission_rate: p.commission_rate, ...r }); }
  return out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).slice(0, limit);
}

// One-click flow: merchant URL → real product data (official API) → my affiliate link → verify → store.
export async function importFromUrl({ url, network_id, advertiserId, programId, category, shipTo = 'US' }) {
  await assertRunning();
  const net_id = network_id || detectNetwork(url);
  const steps = [];
  let data = null;
  const adapter = net_id && ADAPTERS[net_id];
  if (adapter?.product) {
    try { data = await adapter.product(url, { shipTo }); steps.push({ step: 'product_data', ok: true, source: data.merchant_data?.source }); }
    catch (e) { steps.push({ step: 'product_data', ok: false, error: e.message, needs_setup: e.code === 'NOT_CONFIGURED' }); }
  } else steps.push({ step: 'product_data', ok: false, error: net_id === 'amazon_us' ? 'לאמזון אין API נתוני מוצר עד 10 מכירות ב-30 יום — מלא את הפרטים ידנית מעמוד המוצר' : 'אין API נתוני מוצר לרשת הזו — מלא ידנית' });

  const u = new URL(url);
  const name = data?.name || `מוצר מ-${u.hostname}`;
  const existing = data?.external_id ? await one(`SELECT id FROM products WHERE external_id=$1 AND network_id=$2`, [data.external_id, net_id]) : null;
  let productId = existing?.id;
  const fields = {
    name, merchant: data?.merchant || u.hostname.replace(/^www\./, ''), merchant_domain: data?.merchant_domain || u.hostname.replace(/^www\./, ''),
    original_url: data?.original_url || url, price: data?.price ?? null, currency: data?.currency || 'USD', commission_rate: data?.commission_rate ?? null,
    network_id: net_id || null, category: category || null, images: JSON.stringify(data?.images || []), image_rights: data?.image_rights || 'none',
    merchant_data: JSON.stringify({ ...(data?.merchant_data || {}), commission_source: data?.commission_source || null }), external_id: data?.external_id || null,
  };
  if (productId) {
    await q(`UPDATE products SET ${Object.keys(fields).map((k, i) => `${k}=$${i + 2}`).join(',')}, updated_at=now() WHERE id=$1`, [productId, ...Object.values(fields)]);
  } else {
    const slug = slugify(name) + '-' + crypto.randomBytes(2).toString('hex');
    const r = await one(`INSERT INTO products(slug,source,status,${Object.keys(fields).join(',')}) VALUES ($1,'import','candidate',${Object.keys(fields).map((_, i) => '$' + (i + 2)).join(',')}) RETURNING id`, [slug, ...Object.values(fields)]);
    productId = r.id;
  }
  steps.push({ step: 'stored', ok: true, productId });

  // Affiliate link: prefer the link returned by the product API, else the network's link API.
  let affUrl = data?.affiliate_url || null;
  if (!affUrl && adapter?.link) {
    try { affUrl = await adapter.link(url, { advertiserId, programId }); steps.push({ step: 'link_generated', ok: true }); }
    catch (e) { steps.push({ step: 'link_generated', ok: false, error: e.message, needs_setup: e.code === 'NOT_CONFIGURED' }); }
  } else if (affUrl) steps.push({ step: 'link_generated', ok: true, via: 'product API' });
  if (affUrl) {
    const l = await addLink({ product_id: productId, network_id: net_id, affiliate_url: affUrl, source: 'network_api' });
    const chk = await checkLink(l.id);
    steps.push({ step: 'link_verified', ok: chk.status === 'verified', status: chk.status, problems: chk.problems });
  } else if (!adapter?.link) steps.push({ step: 'link_generated', ok: false, error: 'הרשת הזו לא מאפשרת יצירת קישור אוטומטית — הדבק את הקישור מהדשבורד שלה' });

  try { await scoreProduct(productId); } catch { /* trend sources may be unreachable */ }
  const opp = await scoreOpportunity(productId);
  steps.push({ step: 'opportunity_scored', ok: opp.score != null, score: opp.score });
  await log('affiliate_network', 'import', `ייבוא מוצר מ-${u.hostname}: ${name}`, { productId, net_id, steps: steps.map(s => `${s.step}:${s.ok}`) }, 'audit');
  return { productId, network_id: net_id, steps, opportunity: opp };
}

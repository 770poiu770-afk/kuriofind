import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { migrate, q, one, many, getSetting, setSetting } from './db.js';
import { log, notify, setSecret, deleteSecret, redact, slugify, recordIntegration } from './lib/core.js';
import { requireAuth, hasUser, setupFirstUser, login, logout } from './auth.js';
import { renderSite, sitemap } from './site.js';
import { discover, scoreProduct, topProducts, computeScore, collectSignals } from './services/discovery.js';
import { addLink, checkLink, confirmLinkManually, handleRedirect, clickStats } from './services/links.js';
import { createAdsForProduct, MEDIA_DIR, rerunQa } from './services/studio.js';
import { authUrl, handleCallback, checkAccount, publishPost, markManualPublished, collectMetrics } from './services/publishers.js';
import { runCampaign, approveCampaign, performance, applyRules } from './services/campaigns.js';
import { summary, syncAll, importCsv } from './services/earnings.js';
import { execute, AGENTS } from './services/manager.js';
import { integrationReport } from './services/status.js';
import { CATALOG, TO_INVESTIGATE, registrationPlan } from './networks/catalog.js';
import { importFromUrl, rankOpportunities, scoreOpportunity } from './services/opportunities.js';
import { testAdapter } from './networks/adapters.js';
import { profileKit } from './content/profile-kit.js';
import { startScheduler } from './scheduler.js';

const app = new Hono();
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// Security headers
app.use('*', async (c, next) => {
  await next();
  c.header('x-content-type-options', 'nosniff');
  c.header('referrer-policy', 'strict-origin-when-cross-origin');
  if (!c.req.path.startsWith('/media/')) c.header('x-frame-options', 'DENY');
});

const masterKeyOk = () => { const k = process.env.MASTER_KEY || ''; return k.length >= 32 && !k.includes('${{'); };
app.get('/healthz', async c => { await one('SELECT 1'); return c.json({ ok: true, masterKeyOk: masterKeyOk(), mediaDir: !!process.env.MEDIA_DIR, ffmpeg: true }); });

// Static: brand assets, dashboard app, generated media (videos must be publicly fetchable for Instagram's video_url)
app.use('/brand/*', serveStatic({ root: ROOT }));
app.use('/app/*', serveStatic({ root: path.join(ROOT, 'public'), rewriteRequestPath: p => p.replace(/^\/app/, '') }));
app.get('/app', c => c.redirect('/app/'));
app.use('/media/*', serveStatic({ root: MEDIA_DIR, rewriteRequestPath: p => p.replace(/^\/media/, '') }));

// Click-tracking redirect
app.get('/go/:slug', async c => {
  const r = await handleRedirect(c.req.param('slug'), { ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim(), ua: c.req.header('user-agent'), referrer: c.req.header('referer'), country: c.req.header('cf-ipcountry'), post: c.req.query('p'), platform: c.req.query('s') });
  if (r.status === 302) { c.header('cache-control', 'no-store'); c.header('x-robots-tag', 'noindex'); return c.redirect(r.location, 302); }
  return c.html('<h1>Link unavailable</h1><p>This offer is not currently available.</p>', r.status);
});

// OAuth callbacks (official login screens)
app.get('/oauth/:platform/callback', async c => {
  try { await handleCallback(c.req.param('platform'), { code: c.req.query('code'), state: c.req.query('state'), error: c.req.query('error') || c.req.query('error_description') }); return c.redirect('/app/#social?connected=' + c.req.param('platform')); }
  catch (e) { await log('social_publishing', 'oauth_failed', e.message, {}, 'error'); return c.redirect('/app/#social?error=' + encodeURIComponent(e.message)); }
});

// ---------- Auth ----------
app.get('/api/session', async c => c.json({ needsSetup: !(await hasUser()) }));
app.post('/api/setup', async c => { const b = await c.req.json(); try { await setupFirstUser(b.email, b.password); await login(c, b.email, b.password); return c.json({ ok: true }); } catch (e) { return c.json({ error: e.message }, 400); } });
app.post('/api/login', async c => { const b = await c.req.json(); try { await login(c, b.email, b.password); return c.json({ ok: true }); } catch (e) { return c.json({ error: e.message }, 401); } });
app.post('/api/logout', async c => { await logout(c); return c.json({ ok: true }); });

const api = new Hono();
api.use('*', requireAuth);
const wrap = fn => async c => { try { return c.json(await fn(c)); } catch (e) { await log('manager', 'api_error', `${c.req.method} ${c.req.path}: ${e.message}`, {}, 'error'); return c.json({ error: e.message }, e.code === 'STOPPED' ? 423 : 400); } };
const body = c => c.req.json().catch(() => ({}));

api.get('/me', c => c.json(c.get('user')));
api.get('/overview', wrap(async () => {
  const [products, links, videos, posts, clicks7, notifs, stop] = await Promise.all([
    one(`SELECT count(*)::int total, count(*) FILTER (WHERE status IN ('qualified','approved','promoting'))::int active, count(*) FILTER (WHERE coalesce((specs->>'is_product_type')::boolean,false))::int types FROM products`),
    one(`SELECT count(*)::int total, count(*) FILTER (WHERE status='verified')::int verified FROM affiliate_links`),
    one(`SELECT count(*) FILTER (WHERE kind='video')::int videos, count(*) FILTER (WHERE kind='image')::int images FROM creatives`),
    one(`SELECT count(*) FILTER (WHERE status='published')::int published, count(*) FILTER (WHERE status IN ('scheduled','needs_confirmation'))::int queued, count(*) FILTER (WHERE status='failed')::int failed FROM posts`),
    one(`SELECT count(*) FILTER (WHERE NOT is_bot)::int human FROM clicks WHERE created_at > now()-interval '7 days'`),
    many(`SELECT * FROM notifications WHERE NOT read ORDER BY created_at DESC LIMIT 10`),
    getSetting('emergency_stop', false),
  ]);
  const earn = await summary({ days: 30 });
  return { products, links, creatives: videos, posts, clicks7: clicks7.human, clicksSeries: await clickStats({ days: 30 }), earnings: earn, notifications: notifs, emergencyStop: stop, topProducts: (await topProducts({ limit: 6 })) };
}));

api.post('/command', wrap(async c => execute((await body(c)).text || '')));
api.post('/stop', wrap(async () => execute('עצירת חירום')));
api.post('/resume', wrap(async () => execute('בטל עצירה')));

// Products
api.get('/products', wrap(async c => many(`SELECT p.*, n.name network_name, n.status network_status, (SELECT count(*) FROM affiliate_links l WHERE l.product_id=p.id AND l.status='verified')::int verified_links, (SELECT count(*) FROM creatives cr WHERE cr.product_id=p.id AND cr.kind='video')::int videos
  FROM products p LEFT JOIN affiliate_networks n ON n.id=p.network_id WHERE ($1::text IS NULL OR p.status=$1) AND ($2::text IS NULL OR p.category=$2) ORDER BY p.viral_score DESC NULLS LAST, p.id DESC LIMIT 500`, [c.req.query('status') || null, c.req.query('category') || null])));
api.get('/products/:id', wrap(async c => {
  const id = +c.req.param('id');
  return { product: await one('SELECT * FROM products WHERE id=$1', [id]), signals: await many('SELECT * FROM trend_signals WHERE product_id=$1 ORDER BY observed_at DESC LIMIT 40', [id]), links: await many('SELECT * FROM affiliate_links WHERE product_id=$1 ORDER BY id DESC', [id]), creatives: await many('SELECT * FROM creatives WHERE product_id=$1 ORDER BY id DESC LIMIT 60', [id]), posts: await many('SELECT * FROM posts WHERE product_id=$1 ORDER BY id DESC', [id]) };
}));
const PRODUCT_FIELDS = ['name', 'name_he', 'description', 'description_he', 'merchant', 'merchant_domain', 'original_url', 'price', 'currency', 'commission_rate', 'commission_amount', 'commission_conditions', 'network_id', 'category', 'images', 'image_rights', 'specs', 'claims', 'countries', 'marketing_restrictions', 'status', 'availability'];
api.post('/products', wrap(async c => {
  const b = await body(c);
  if (!b.name) throw new Error('שם מוצר חובה');
  const slug = slugify(b.name) + '-' + crypto.randomBytes(2).toString('hex');
  const cols = PRODUCT_FIELDS.filter(f => b[f] !== undefined && b[f] !== '');
  const vals = cols.map(f => (typeof b[f] === 'object' ? JSON.stringify(b[f]) : b[f]));
  const r = await one(`INSERT INTO products(slug,source${cols.map(c => ',' + c).join('')}) VALUES ($1,'manual'${cols.map((_, i) => ',$' + (i + 2)).join('')}) RETURNING *`, [slug, ...vals]);
  await log('product_research', 'product_added', `מוצר נוסף: ${r.name}`, { id: r.id }, 'audit');
  return r;
}));
api.patch('/products/:id', wrap(async c => {
  const b = await body(c); const cols = PRODUCT_FIELDS.filter(f => b[f] !== undefined);
  if (!cols.length) return { ok: true };
  const r = await one(`UPDATE products SET ${cols.map((f, i) => `${f}=$${i + 2}`).join(',')}, updated_at=now() WHERE id=$1 RETURNING *`, [+c.req.param('id'), ...cols.map(f => (b[f] !== null && typeof b[f] === 'object' ? JSON.stringify(b[f]) : b[f] === '' ? null : b[f]))]);
  await log('product_research', 'product_updated', `מוצר עודכן: ${r.name}`, { fields: cols }, 'audit');
  return r;
}));
api.delete('/products/:id', wrap(async c => { await q(`UPDATE products SET status='rejected' WHERE id=$1`, [+c.req.param('id')]); return { ok: true }; }));
api.post('/products/:id/score', wrap(async c => scoreProduct(+c.req.param('id'))));
api.post('/products/:id/ads', wrap(async c => { const b = await body(c); return createAdsForProduct(+c.req.param('id'), { lang: b.lang || 'en', concepts: b.concepts || 3 }); }));
api.post('/products/:id/image', async c => {
  try {
    const f = (await c.req.parseBody()).file;
    if (!f || typeof f === 'string') throw new Error('לא התקבל קובץ');
    const ext = (f.type === 'image/png' ? 'png' : f.type === 'image/jpeg' ? 'jpg' : null);
    if (!ext) throw new Error('רק PNG או JPEG');
    const id = +c.req.param('id'); const dir = path.join(MEDIA_DIR, `p${id}`); fs.mkdirSync(dir, { recursive: true });
    const name = `upload_${Date.now()}.${ext}`; fs.writeFileSync(path.join(dir, name), Buffer.from(await f.arrayBuffer()));
    const p = await one('SELECT images FROM products WHERE id=$1', [id]);
    await q('UPDATE products SET images=$2 WHERE id=$1', [id, JSON.stringify([`/media/p${id}/${name}`, ...(p.images || [])])]);
    return c.json({ ok: true, url: `/media/p${id}/${name}` });
  } catch (e) { return c.json({ error: e.message }, 400); }
});
api.post('/discover', wrap(async c => discover(await body(c))));
api.post('/signals/preview', wrap(async c => { const b = await body(c); const s = await collectSignals(b.term, b.article); const r = computeScore({ category: b.category, specs: {} }, s.signals, null); await recordIntegration('wikipedia', s.signals.some(x => x.source === 'wikipedia_pageviews') ? 'verified' : 'connected_untested', 'נשלפו נתונים אמיתיים'); return { ...r, ...s }; }));

// Networks & links
api.get('/networks', wrap(() => many('SELECT * FROM affiliate_networks ORDER BY id')));
// Real IDs only: format checks per network, placeholder rejection, and written evidence before activation.
const ID_RULES = {
  amazon_us: { field: 'tracking_tag', re: /^[a-z0-9][a-z0-9-]{1,40}-2\d$/, msg: 'Tracking ID של אמזון ארה"ב נראה כמו name-20 (בדיוק כפי שמופיע ב-Associates Central)' },
  aliexpress: { field: 'tracking_tag', re: /^[A-Za-z0-9_-]{2,64}$/, msg: 'הזן את ה-Tracking ID שיצרת ב-AliExpress Portals (Account → Tracking ID)' },
  awin: { field: 'publisher_id', re: /^\d{3,10}$/, msg: 'Publisher ID של Awin הוא מספר' },
  cj: { field: 'publisher_id', re: /^\d{5,10}$/, msg: 'מזהה CJ (PID / Website ID) הוא מספר' },
  impact: { field: 'publisher_id', re: /^[A-Za-z0-9-]{4,40}$/, msg: 'הזן את ה-Account SID / Partner ID מ-impact.com' },
  ebay: { field: 'publisher_id', re: /^\d{10}$/, msg: 'EPN Campaign ID הוא מספר בן 10 ספרות' },
  admitad: { field: 'publisher_id', re: /^\d{3,12}$/, msg: 'הזן את ה-Ad space ID מ-Admitad' },
  clickbank: { field: 'publisher_id', re: /^[A-Za-z0-9]{5,10}$/, msg: 'ה-Account nickname של ClickBank' },
  rakuten: { field: 'publisher_id', re: /^[A-Za-z0-9*/_-]{6,40}$/, msg: 'הזן את ה-Publisher ID / SID מ-Rakuten' },
  flexoffers: { field: 'publisher_id', re: /^\d{4,12}$/, msg: 'הזן את ה-Publisher ID מ-FlexOffers' },
};
const PLACEHOLDER = /(test|example|placeholder|dummy|fake|xxx|demo|your[-_ ]?id|changeme|1234)/i;
api.patch('/networks/:id', wrap(async c => {
  const b = await body(c); const id = c.req.param('id');
  const cur = await one('SELECT * FROM affiliate_networks WHERE id=$1', [id]);
  const next = { ...cur, ...b };
  for (const k of ['publisher_id', 'tracking_tag']) if (b[k]) { b[k] = String(b[k]).trim(); if (PLACEHOLDER.test(b[k])) throw new Error('הערך נראה כמו מזהה זמני/דמה. הזן רק את המזהה האמיתי מהחשבון שלך.'); }
  if (['approved', 'active_under_review'].includes(next.status) && !['approved', 'active_under_review'].includes(cur.status)) {
    const rule = ID_RULES[id];
    if (rule && !rule.re.test(String(next[rule.field] || '').trim())) throw new Error('לא ניתן לסמן כפעיל: ' + rule.msg);
    if (!String(b.evidence || '').trim()) throw new Error('לא ניתן לסמן כפעיל בלי לתעד איך זה אומת (למשל: "מייל אישור מ-Amazon מתאריך…")');
    b.activated_at = new Date().toISOString();
  }
  if (next.status === 'applied' && !cur.applied_at) b.applied_at = new Date().toISOString();
  const f = ['status', 'publisher_id', 'tracking_tag', 'notes', 'evidence', 'activated_at', 'applied_at'].filter(k => b[k] !== undefined);
  const r = await one(`UPDATE affiliate_networks SET ${f.map((k, i) => `${k}=$${i + 2}`).join(',')}, updated_at=now() WHERE id=$1 RETURNING *`, [id, ...f.map(k => b[k])]);
  await log('affiliate_network', 'network_updated', `רשת ${r.name} עודכנה: ${r.status}`, { fields: f }, 'audit');
  return r;
}));
api.get('/links', wrap(() => many(`SELECT l.*, p.name product_name, (SELECT count(*) FROM clicks k WHERE k.link_id=l.id AND NOT k.is_bot)::int clicks FROM affiliate_links l LEFT JOIN products p ON p.id=l.product_id ORDER BY l.id DESC`)));
api.post('/links', wrap(async c => addLink(await body(c))));
api.post('/links/:id/check', wrap(async c => checkLink(+c.req.param('id'))));
api.post('/links/:id/confirm', wrap(async c => { await confirmLinkManually(+c.req.param('id'), (await body(c)).note); return { ok: true }; }));

// Multi-network catalog, opportunities, one-click import
api.get('/catalog', wrap(async () => { const db = Object.fromEntries((await many('SELECT * FROM affiliate_networks')).map(n => [n.id, n])); return { networks: CATALOG.map(n => ({ ...n, account: db[n.id] || null })), plan: registrationPlan(), to_investigate: TO_INVESTIGATE }; }));
api.post('/import', wrap(async c => { const b = await body(c); if (!/^https:\/\//.test(b.url || '')) throw new Error('הדבק קישור https למוצר'); return importFromUrl(b); }));
api.get('/kit', wrap(() => profileKit()));
api.get('/opportunities', wrap(() => rankOpportunities({ limit: 100 })));
api.post('/products/:id/opportunity', wrap(async c => scoreOpportunity(+c.req.param('id'))));
api.post('/adapters/:id/test', wrap(async c => testAdapter(c.req.param('id'))));

// Creatives
api.get('/creatives', wrap(async c => many(`SELECT cr.*, p.name product_name FROM creatives cr LEFT JOIN products p ON p.id=cr.product_id WHERE ($1::text IS NULL OR cr.kind=$1) ORDER BY cr.id DESC LIMIT 300`, [c.req.query('kind') || null])));
api.post('/creatives/:id/qa', wrap(async c => rerunQa(+c.req.param('id'))));
api.post('/creatives/:id/approve', wrap(async c => { await q('UPDATE creatives SET approved_by_user=true WHERE id=$1 AND qa_status=\'passed\'', [+c.req.param('id')]); await log('qa', 'creative_approved', `קריאייטיב #${c.req.param('id')} אושר ידנית`, {}, 'audit'); return { ok: true }; }));

// Social accounts & posts
api.get('/social', wrap(() => many('SELECT platform,handle,display_name,status,scopes,token_expires_at,publish_mode,last_error,last_checked,meta FROM social_accounts ORDER BY platform')));
api.post('/social/:p/connect', wrap(async c => ({ url: await authUrl(c.req.param('p')) })));
api.post('/social/:p/check', wrap(async c => checkAccount(c.req.param('p'))));
api.post('/social/:p/disconnect', wrap(async c => { await deleteSecret(`${c.req.param('p')}_token`); await q(`UPDATE social_accounts SET status='not_connected' WHERE platform=$1`, [c.req.param('p')]); return { ok: true }; }));
api.get('/posts', wrap(() => many(`SELECT po.*, cr.file_path, cr.thumb_path, cr.concept, pr.name product_name FROM posts po LEFT JOIN creatives cr ON cr.id=po.creative_id LEFT JOIN products pr ON pr.id=po.product_id ORDER BY coalesce(po.scheduled_at, po.created_at) DESC LIMIT 300`)));
api.post('/posts', wrap(async c => {
  const b = await body(c); const cr = await one('SELECT * FROM creatives WHERE id=$1', [b.creative_id]);
  const l = await one(`SELECT * FROM affiliate_links WHERE product_id=$1 AND status='verified' ORDER BY last_checked DESC LIMIT 1`, [cr.product_id]);
  if (!l) throw new Error('אין קישור אפיליאייט מאומת למוצר — לא ניתן לתזמן פוסט');
  let camp = cr.campaign_id;
  if (!camp) camp = (await one(`INSERT INTO campaigns(product_id,name,status) VALUES ($1,'ידני','approved') RETURNING id`, [cr.product_id])).id;
  return one(`INSERT INTO posts(creative_id,campaign_id,product_id,platform,link_id,status,scheduled_at,caption) VALUES ($1,$2,$3,$4,$5,'needs_confirmation',$6,$7) RETURNING *`, [cr.id, camp, cr.product_id, b.platform || cr.platform, l.id, b.scheduled_at || new Date(), cr.caption]);
}));
api.post('/posts/:id/publish', wrap(async c => publishPost(+c.req.param('id'), { userConfirmed: !!(await body(c)).confirm })));
api.post('/posts/:id/manual', wrap(async c => markManualPublished(+c.req.param('id'), (await body(c)).url)));
api.post('/posts/:id/cancel', wrap(async c => { await q(`UPDATE posts SET status='cancelled' WHERE id=$1`, [+c.req.param('id')]); return { ok: true }; }));

// Campaigns
api.get('/campaigns', wrap(() => many(`SELECT c.*, p.name product_name, (SELECT count(*) FROM posts po WHERE po.campaign_id=c.id)::int posts, (SELECT count(*) FROM creatives cr WHERE cr.campaign_id=c.id AND cr.kind='video')::int videos FROM campaigns c LEFT JOIN products p ON p.id=c.product_id ORDER BY c.id DESC`)));
api.post('/campaigns', wrap(async c => { const b = await body(c); try { return await runCampaign(+b.productId, { lang: b.lang || 'en' }); } catch (e) { return { error: e.message, steps: e.steps }; } }));
api.post('/campaigns/:id/approve', wrap(async c => { await approveCampaign(+c.req.param('id')); return { ok: true }; }));
api.post('/campaigns/:id/pause', wrap(async c => { await q(`UPDATE campaigns SET status='paused' WHERE id=$1`, [+c.req.param('id')]); await q(`UPDATE posts SET status='needs_confirmation' WHERE campaign_id=$1 AND status='scheduled'`, [+c.req.param('id')]); return { ok: true }; }));

// Analytics & earnings
api.get('/analytics', wrap(async () => ({ performance: await performance({ days: 60 }), clicks: await clickStats({ days: 60 }), byPlatform: await many(`SELECT coalesce(platform,'web/other') platform, count(*) FILTER (WHERE NOT is_bot)::int clicks FROM clicks GROUP BY 1`) })));
api.post('/analytics/refresh', wrap(() => collectMetrics()));
api.get('/earnings', wrap(async c => summary({ days: +(c.req.query('days') || 30) })));
api.get('/earnings/list', wrap(() => many('SELECT * FROM commissions ORDER BY order_date DESC NULLS LAST LIMIT 500')));
api.post('/earnings/sync', wrap(() => syncAll()));
api.post('/earnings/import', wrap(async c => { const b = await body(c); return importCsv(b.network_id, b.csv); }));
api.get('/payouts', wrap(() => many('SELECT * FROM payouts ORDER BY paid_at DESC NULLS LAST')));
api.post('/payouts', wrap(async c => { const b = await body(c); return one(`INSERT INTO payouts(network_id,external_id,amount,currency,status,paid_at,source) VALUES ($1,$2,$3,$4,'paid',$5,'user_entered_from_statement') RETURNING *`, [b.network_id, b.reference || crypto.randomUUID(), b.amount, b.currency || 'USD', b.paid_at]); }));

// Rules, activity, settings, secrets, status, backup
api.get('/rules', wrap(() => many('SELECT * FROM automation_rules ORDER BY id')));
api.patch('/rules/:id', wrap(async c => { const b = await body(c); await q('UPDATE automation_rules SET enabled=coalesce($2,enabled), rule=coalesce($3,rule) WHERE id=$1', [+c.req.param('id'), b.enabled ?? null, b.rule ? JSON.stringify(b.rule) : null]); return { ok: true }; }));
api.post('/rules/run', wrap(() => applyRules()));
api.get('/activity', wrap(async c => many(`SELECT * FROM activity_log WHERE ($1::text IS NULL OR agent=$1) ORDER BY id DESC LIMIT 300`, [c.req.query('agent') || null])));
api.get('/agents', wrap(async () => many(`SELECT agent, count(*)::int actions, max(created_at) last, count(*) FILTER (WHERE level='error')::int errors FROM activity_log WHERE created_at > now()-interval '7 days' GROUP BY 1`).then(r => ({ agents: AGENTS, stats: r }))));
api.get('/notifications', wrap(() => many('SELECT * FROM notifications ORDER BY id DESC LIMIT 100')));
api.post('/notifications/read', wrap(async () => { await q('UPDATE notifications SET read=true'); return { ok: true }; }));
api.get('/settings', wrap(async () => Object.fromEntries((await many('SELECT key,value FROM settings')).map(r => [r.key, r.value]))));
const EDITABLE_SETTINGS = ['public_domain', 'social_profiles', 'limits', 'require_user_approval_before_publish', 'language', 'discovery', 'business', 'youtube_api_audited', 'tiktok_api_audited'];
api.put('/settings/:key', wrap(async c => { const k = c.req.param('key'); if (!EDITABLE_SETTINGS.includes(k)) throw new Error('הגדרה לא ניתנת לעריכה'); await setSetting(k, (await body(c)).value); await log('security', 'setting_changed', `הגדרה שונתה: ${k}`, {}, 'audit'); return { ok: true }; }));
const SECRET_NAMES = ['aliexpress_api', 'ebay_api', 'anthropic_api_key', 'openai_api_key', 'youtube_api_key', 'reddit_app', 'youtube_app', 'instagram_app', 'tiktok_app', 'awin_api', 'impact_api', 'cj_api'];
api.get('/secrets', wrap(async () => { const have = await many('SELECT name, updated_at FROM secrets'); return SECRET_NAMES.map(n => ({ name: n, set: have.some(h => h.name === n), updated_at: have.find(h => h.name === n)?.updated_at || null })); }));
api.put('/secrets/:name', wrap(async c => { const n = c.req.param('name'); if (!SECRET_NAMES.includes(n)) throw new Error('שם סוד לא מוכר'); const v = (await body(c)).value; if (!v) throw new Error('ערך ריק'); await setSecret(n, typeof v === 'string' ? v.trim() : JSON.stringify(v)); return { ok: true }; }));
api.delete('/secrets/:name', wrap(async c => { await deleteSecret(c.req.param('name')); return { ok: true }; }));
api.get('/integrations', wrap(() => integrationReport()));
api.get('/backup', async c => {
  const tables = ['settings', 'affiliate_networks', 'products', 'trend_signals', 'affiliate_links', 'campaigns', 'creatives', 'posts', 'commissions', 'payouts', 'automation_rules', 'social_accounts'];
  const data = {}; for (const t of tables) data[t] = await many(`SELECT * FROM ${t}`);
  await log('security', 'backup_export', 'גיבוי יוצא (ללא סודות)', {}, 'audit');
  c.header('content-disposition', `attachment; filename="kuriofind-backup-${new Date().toISOString().slice(0, 10)}.json"`);
  return c.json({ version: 1, exportedAt: new Date().toISOString(), note: 'secrets/tokens intentionally excluded', data });
});
api.post('/restore', wrap(async c => {
  const b = await body(c); if (b.version !== 1 || !b.data) throw new Error('קובץ גיבוי לא תקין');
  let n = 0;
  for (const t of ['affiliate_networks', 'products', 'affiliate_links', 'automation_rules']) {
    for (const row of b.data[t] || []) {
      const cols = Object.keys(row); const vals = cols.map(k => (row[k] !== null && typeof row[k] === 'object' && !(row[k] instanceof Date) ? JSON.stringify(row[k]) : row[k]));
      await q(`INSERT INTO ${t}(${cols.join(',')}) VALUES (${cols.map((_, i) => '$' + (i + 1)).join(',')}) ON CONFLICT DO NOTHING`, vals); n++;
    }
  }
  for (const t of ['products', 'affiliate_links', 'automation_rules']) await q(`SELECT setval(pg_get_serial_sequence('${t}','id'), coalesce((SELECT max(id) FROM ${t}),1))`);
  await log('security', 'restore', `שוחזרו ${n} רשומות מגיבוי`, {}, 'audit');
  return { restored: n };
}));
app.route('/api', api);

// Public website
app.get('/robots.txt', c => c.text('User-agent: *\nAllow: /\nDisallow: /app/\nDisallow: /api/\nDisallow: /go/\nSitemap: /sitemap.xml\n'));
app.get('/sitemap.xml', async c => { c.header('content-type', 'application/xml'); return c.body(await sitemap()); });
app.get('*', async c => { const html = await renderSite(c.req.path, c.req.query()); return html ? c.html(html) : c.html('<h1>404</h1>', 404); });

app.onError(async (e, c) => { console.error(redact(e.stack || e.message)); return c.json({ error: 'internal error' }, 500); });

const port = +(process.env.PORT || 3000);
await migrate();
startScheduler();
serve({ fetch: app.fetch, port });
console.log(`Kuriofind listening on :${port}`);
export default app;

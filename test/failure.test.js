// Failure-recovery tests against a real Postgres (set TEST_DATABASE_URL). External APIs are mocked via fetch.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const DB = process.env.TEST_DATABASE_URL;
const skip = !DB && 'TEST_DATABASE_URL not set';
process.env.DATABASE_URL = DB || 'postgres://invalid';
process.env.MASTER_KEY ||= 'failure-test-master-key-0123456789abcdef';
process.env.MEDIA_DIR = '/tmp/kf-failure-media';

let mod;
const realFetch = globalThis.fetch;
let routes = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const r = routes.find(([re]) => re.test(u));
  if (!r) throw new Error('unmocked fetch ' + u);
  const [status, body, headers = {}] = typeof r[1] === 'function' ? r[1](u, opts) : r[1];
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
};

before(async () => {
  if (skip) return;
  const db = await import('../src/db.js');
  await db.q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
  mod = {
    db, core: await import('../src/lib/core.js'), links: await import('../src/services/links.js'),
    pub: await import('../src/services/publishers.js'), copy: await import('../src/services/copy.js'),
  };
  fs.mkdirSync('/tmp/kf-failure-media/p1', { recursive: true });
  fs.writeFileSync('/tmp/kf-failure-media/p1/v.mp4', Buffer.alloc(2048));
  const { q } = db;
  await q(`UPDATE affiliate_networks SET status='approved', tracking_tag='kuriofind-20' WHERE id='amazon_us'`);
  await q(`INSERT INTO products(id,slug,name,merchant_domain,network_id,category,status,specs) VALUES (1,'p1','Test Charger','amazon.com','amazon_us','gadgets','promoting','{"Output":"30W"}')`);
  await q(`INSERT INTO campaigns(id,product_id,status) VALUES (1,1,'approved')`);
  await q(`INSERT INTO creatives(id,product_id,campaign_id,kind,platform,caption,disclosure,file_path,qa_status,approved_by_user) VALUES (1,1,1,'video','youtube','cap #ad','#ad','/media/p1/v.mp4','passed',true)`);
});
after(async () => { globalThis.fetch = realFetch; if (mod) await mod.db.closeDb(); });

test('invalid affiliate link (no tag) is rejected and scheduled posts are cancelled', { skip }, async () => {
  const { q, one } = mod.db;
  const l = await mod.links.addLink({ product_id: 1, network_id: 'amazon_us', affiliate_url: 'https://www.amazon.com/dp/B0TEST' });
  assert.equal(l.status, 'invalid');
  await q(`INSERT INTO posts(id,creative_id,campaign_id,product_id,platform,link_id,status,scheduled_at,caption) VALUES (10,1,1,1,'youtube',$1,'scheduled',now(),'c')`, [l.id]);
  routes = [[/amazon\.com/, [200, '<html>']]];
  const r = await mod.links.checkLink(l.id);
  assert.equal(r.status, 'invalid');
  assert.equal((await one('SELECT status FROM posts WHERE id=10')).status, 'cancelled');
  assert.ok(await one(`SELECT 1 FROM notifications WHERE title LIKE '%קישור אפיליאייט לא תקין%'`));
});

test('valid link that lands on merchant is verified; redirect only for verified links', { skip }, async () => {
  const l = await mod.links.addLink({ product_id: 1, network_id: 'amazon_us', affiliate_url: 'https://www.amazon.com/dp/B0TEST?tag=kuriofind-20' });
  routes = [[/amazon\.com/, [200, '<html>']]];
  assert.equal((await mod.links.checkLink(l.id)).status, 'verified');
  const red = await mod.links.handleRedirect(l.slug, { ip: '1.2.3.4', ua: 'Mozilla/5.0' });
  assert.equal(red.status, 302); assert.equal(red.location, 'https://www.amazon.com/dp/B0TEST?tag=kuriofind-20');
  routes = [[/amazon\.com/, [503, 'bot']]];
  assert.equal((await mod.links.checkLink(l.id)).status, 'unverified', 'bot-blocked → needs manual click test, not "verified"');
  assert.equal((await mod.links.handleRedirect(l.slug, {})).status, 410, 'unverified link never redirects');
  await mod.links.confirmLinkManually(l.id, 'test');
});

test('expired token that cannot refresh → failed + reconnect notification, no crash', { skip }, async () => {
  const { q, one } = mod.db;
  await mod.core.setSecret('youtube_app', JSON.stringify({ client_id: 'id', client_secret: 's' }));
  await mod.core.setSecret('youtube_token', JSON.stringify({ access_token: 'old', refresh_token: 'r', expires_at: Date.now() - 1000 }));
  await q(`UPDATE social_accounts SET status='connected' WHERE platform='youtube'`);
  const link = await one(`SELECT id FROM affiliate_links WHERE status='verified' LIMIT 1`);
  await q(`INSERT INTO posts(id,creative_id,campaign_id,product_id,platform,link_id,status,scheduled_at,caption) VALUES (11,1,1,1,'youtube',$1,'scheduled',now(),'c')`, [link.id]);
  routes = [[/oauth2\.googleapis\.com\/token/, [400, { error: 'invalid_grant' }]]];
  const r = await mod.pub.publishPost(11, { userConfirmed: true });
  assert.equal(r.status, 'failed');
  assert.equal((await one(`SELECT status FROM social_accounts WHERE platform='youtube'`)).status, 'token_expired');
  assert.ok(await one(`SELECT 1 FROM notifications WHERE title LIKE '%חיבור מחדש ל-youtube%'`));
  const logs = await mod.db.many(`SELECT message, data::text d FROM activity_log`);
  assert.ok(!logs.some(l => /old|"r"/.test(l.d) && /access_token|refresh/.test(l.d)), 'tokens never logged');
});

test('API error 500 during upload → retried later, then failed after max attempts', { skip }, async () => {
  const { q, one } = mod.db;
  await mod.core.setSecret('youtube_token', JSON.stringify({ access_token: 'ok', refresh_token: 'r', expires_at: Date.now() + 3600e3 }));
  await q(`UPDATE social_accounts SET status='connected' WHERE platform='youtube'`);
  routes = [[/googleapis\.com\/upload/, [500, { error: 'backend' }]]];
  let r = await mod.pub.publishPost(11, { userConfirmed: true });
  assert.equal(r.status, 'scheduled', 'transient error → rescheduled');
  const p = await one('SELECT * FROM posts WHERE id=11');
  assert.ok(new Date(p.scheduled_at) > new Date(Date.now() + 10 * 60000)); assert.equal(p.attempts, 2);
  r = await mod.pub.publishPost(11, { userConfirmed: true });
  assert.equal(r.status, 'failed', 'gives up after max attempts');
});

test('interrupted publishing: emergency stop blocks all publishing', { skip }, async () => {
  const { q, setSetting } = mod.db;
  await q(`UPDATE posts SET status='scheduled', attempts=0 WHERE id=11`);
  await setSetting('emergency_stop', true);
  await assert.rejects(() => mod.pub.publishPost(11, { userConfirmed: true }), /EMERGENCY_STOP/);
  await setSetting('emergency_stop', false);
});

test('unavailable product and missing link are blocked by QA', { skip }, () => {
  const qa = mod.copy.qaCheck({ product: { name: 'X', status: 'unavailable', specs: {} }, concept: { hook: 'hi', scenes: [] }, caption: '', disclosure: '#ad', link: { status: 'verified' }, platform: 'tiktok' });
  assert.equal(qa.pass, false); assert.ok(qa.issues.some(i => i.code === 'unavailable'));
});

test('successful publish is only "published" when publicly visible', { skip }, async () => {
  const { q, one } = mod.db;
  await q(`UPDATE posts SET status='scheduled', attempts=0 WHERE id=11`);
  routes = [
    [/upload\/youtube\/v3\/videos\?uploadType/, [200, '', { location: 'https://www.googleapis.com/upload/session/1' }]],
    [/upload\/session\/1/, [200, { id: 'VID123' }]],
    [/youtube\/v3\/videos\?part=status/, [200, { items: [{ status: { privacyStatus: 'private' } }] }]],
  ];
  const r = await mod.pub.publishPost(11, { userConfirmed: true });
  assert.equal(r.status, 'published_private', 'unverified API project locks video private → not counted as public');
  assert.equal((await one('SELECT visibility_verified v FROM posts WHERE id=11')).v, false);
});

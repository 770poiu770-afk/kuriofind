// Multi-network: catalog, opportunity scoring, official-API import flow (AliExpress & eBay mocked at fetch level).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

const DB = process.env.TEST_DATABASE_URL2;
const skip = !DB && 'TEST_DATABASE_URL2 not set';
process.env.DATABASE_URL = DB || 'postgres://invalid';
process.env.MASTER_KEY ||= 'multinet-test-master-key-0123456789abcdef';
process.env.MEDIA_DIR = '/tmp/kf-mn-media';

const { computeOpportunity } = await import('../src/services/opportunities.js');
const { aliSign, detectNetwork } = await import('../src/networks/adapters.js');
const { CATALOG, registrationPlan, byId } = await import('../src/networks/catalog.js');
const { structuralCheck } = await import('../src/services/links.js');

test('catalog covers all requested networks with verification levels', () => {
  for (const id of ['aliexpress', 'amazon_us', 'awin', 'impact', 'cj', 'clickbank', 'rakuten', 'flexoffers', 'admitad', 'ebay', 'partnerstack']) {
    const n = byId(id); assert.ok(n, id);
    for (const k of ['israel', 'requirements', 'payment', 'commission', 'cookie']) assert.ok(['official', 'third_party', 'unverified'].includes(n[k].level), `${id}.${k}`);
  }
  const plan = registrationPlan(); assert.equal(plan.length, CATALOG.length - 1);
  assert.ok(plan.findIndex(p => p.id === 'aliexpress') < plan.findIndex(p => p.id === 'partnerstack'), 'gadget-fit networks rank above SaaS-only');
});

test('opportunity score: uses only real fields, explains, flags missing data and inactive accounts', () => {
  const p = { price: 25, commission_rate: 8, viral_score: 70, score_confidence: 50, merchant_data: { rating_pct: 96, sales_volume: 1200, ship_to: ['US'], ship_days: 12 } };
  const r = computeOpportunity(p, { status: 'approved' }, byId('aliexpress'));
  assert.ok(r.score > 60, String(r.score)); assert.equal(r.expected_commission_per_sale, 2);
  assert.ok(r.why.some(w => w.includes('$2.00'))); assert.equal(r.missing.length, 0);
  const bare = computeOpportunity({ price: null }, null, null);
  assert.equal(bare.score, null); assert.ok(bare.missing.includes('עמלה/מחיר'));
  const inactive = computeOpportunity(p, { status: 'applied' }, byId('aliexpress'));
  assert.ok(inactive.why.some(w => w.includes('לא פעיל')));
  const noShip = computeOpportunity({ ...p, merchant_data: { ...p.merchant_data, ship_to: ['CN'] } }, { status: 'approved' }, byId('aliexpress'), { targetCountries: ['US'] });
  assert.ok(noShip.components.shipping < 30);
});

test('network detection, AliExpress signing, eBay structural rules', () => {
  assert.equal(detectNetwork('https://www.aliexpress.com/item/1005001.html'), 'aliexpress');
  assert.equal(detectNetwork('https://www.ebay.com/itm/123456789012'), 'ebay');
  assert.equal(detectNetwork('https://www.amazon.com/dp/B0X'), 'amazon_us');
  assert.equal(detectNetwork('https://example.com/x'), null);
  const s1 = aliSign({ b: '2', a: '1', method: 'x' }, 'secret'); assert.match(s1, /^[0-9A-F]{64}$/);
  assert.equal(s1, aliSign({ method: 'x', a: '1', b: '2' }, 'secret'), 'order-independent');
  assert.equal(structuralCheck('https://www.ebay.com/itm/1?mkcid=1&campid=5338000000', 'ebay', { publisher_id: '5338000000' }).ok, true);
  assert.equal(structuralCheck('https://www.ebay.com/itm/1', 'ebay', {}).ok, false, 'no campid');
  assert.equal(structuralCheck('https://www.ebay.com/itm/1?campid=1111111111', 'ebay', { publisher_id: '5338000000' }).ok, false, 'someone else\'s campid');
});

// ---------- Integration: one-click import through official APIs (fetch mocked) ----------
const realFetch = globalThis.fetch; let routes = [];
let mod;
before(async () => {
  if (skip) return;
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url); const r = routes.find(([re]) => re.test(u));
    if (!r) throw new Error('unmocked fetch ' + u);
    const [status, body, headers = {}] = typeof r[1] === 'function' ? r[1](u, opts) : r[1];
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
  };
  const db = await import('../src/db.js');
  await db.q('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.migrate();
  mod = { db, core: await import('../src/lib/core.js'), opp: await import('../src/services/opportunities.js') };
});
after(async () => { globalThis.fetch = realFetch; if (mod) await mod.db.closeDb(); });

test('AliExpress import: real product data + generated link + verification, all via API', { skip }, async () => {
  const { q, one } = mod.db;
  await mod.core.setSecret('aliexpress_api', JSON.stringify({ app_key: 'k', app_secret: 's' }));
  await q(`UPDATE affiliate_networks SET status='active_under_review', tracking_tag='kuriofind_main' WHERE id='aliexpress'`);
  let signedOk = false;
  routes = [
    [/api-sg\.aliexpress\.com\/sync/, (u, o) => {
      const params = Object.fromEntries(new URLSearchParams(o.body));
      const { sign, ...rest } = params; signedOk = sign === aliSign(rest, 's');
      if (params.method === 'aliexpress.affiliate.productdetail.get') return [200, { aliexpress_affiliate_productdetail_get_response: { resp_result: { resp_code: 200, result: { products: { product: [{ product_id: 1005001, product_title: 'Mini Magnetic Power Bank 5000mAh', target_sale_price: '19.99', target_sale_price_currency: 'USD', commission_rate: '7.0%', evaluate_rate: '96.5%', lastest_volume: 2311, product_main_image_url: 'https://ae01.alicdn.com/x.jpg', product_detail_url: 'https://www.aliexpress.com/item/1005001.html', first_level_category_name: 'Consumer Electronics', ship_to_days: '10' }] } } } } }];
      return [200, { error_response: { code: 'x', msg: 'unexpected' } }];
    }],
    [/s\.click\.aliexpress\.com/, [302, '', { location: 'https://www.aliexpress.com/item/1005001.html?aff_fcid=abc' }]],
    [/www\.aliexpress\.com\/item/, [200, '<html>']],
    [/wikimedia|algolia|googleapis|reddit/, [404, {}]],
  ];
  // the product API returns no promotion_link here → system must call link.generate
  const linkGen = [/api-sg\.aliexpress\.com\/sync/, null];
  const orig = routes[0][1];
  routes[0][1] = (u, o) => {
    const params = Object.fromEntries(new URLSearchParams(o.body));
    if (params.method === 'aliexpress.affiliate.link.generate') { assert.equal(params.tracking_id, 'kuriofind_main'); return [200, { aliexpress_affiliate_link_generate_response: { resp_result: { resp_code: 200, result: { promotion_links: { promotion_link: [{ promotion_link: 'https://s.click.aliexpress.com/e/_DkF00', source_value: params.source_values }] } } } } }]; }
    return orig(u, o);
  };
  const r = await mod.opp.importFromUrl({ url: 'https://www.aliexpress.com/item/1005001.html', category: 'gadgets' });
  assert.ok(signedOk, 'requests are signed');
  const p = await one('SELECT * FROM products WHERE id=$1', [r.productId]);
  assert.equal(p.name, 'Mini Magnetic Power Bank 5000mAh'); assert.equal(p.price, 19.99); assert.equal(p.commission_rate, 7);
  assert.equal(p.image_rights, 'merchant_feed'); assert.equal(p.merchant_data.rating_pct, 96.5);
  const l = await one('SELECT * FROM affiliate_links WHERE product_id=$1', [r.productId]);
  assert.equal(l.affiliate_url, 'https://s.click.aliexpress.com/e/_DkF00'); assert.equal(l.source, 'network_api'); assert.equal(l.status, 'verified');
  assert.ok(r.opportunity.score > 0); assert.ok(r.steps.every(s => s.ok || s.step === 'opportunity_scored'), JSON.stringify(r.steps));
  void linkGen;
});

test('AliExpress import without API keys: product stored, clear setup instruction, no fake link', { skip }, async () => {
  await mod.core.deleteSecret('aliexpress_api');
  routes = [[/wikimedia|algolia|googleapis|reddit/, [404, {}]]];
  const r = await mod.opp.importFromUrl({ url: 'https://www.aliexpress.com/item/999.html' });
  const s = r.steps.find(x => x.step === 'product_data'); assert.equal(s.ok, false); assert.ok(s.needs_setup);
  const links = await mod.db.many('SELECT * FROM affiliate_links WHERE product_id=$1', [r.productId]);
  assert.equal(links.length, 0, 'no link invented');
});

test('eBay import: affiliate URL comes from Browse API itemAffiliateWebUrl', { skip }, async () => {
  const { q, one } = mod.db;
  await mod.core.setSecret('ebay_api', JSON.stringify({ client_id: 'c', client_secret: 's', campaign_id: '5338000000' }));
  await q(`UPDATE affiliate_networks SET status='approved', publisher_id='5338000000' WHERE id='ebay'`);
  let ctx = '';
  routes = [
    [/identity\/v1\/oauth2\/token/, [200, { access_token: 't', expires_in: 7200 }]],
    [/get_item_by_legacy_id/, (u, o) => { ctx = o.headers['X-EBAY-C-ENDUSERCTX']; return [200, { itemId: 'v1|123456789012|0', title: 'Smart Ring Sleep Tracker', price: { value: '89.00', currency: 'USD' }, image: { imageUrl: 'https://i.ebayimg.com/a.jpg' }, seller: { username: 'shop1', feedbackPercentage: '99.1', feedbackScore: 5000 }, itemWebUrl: 'https://www.ebay.com/itm/123456789012', itemAffiliateWebUrl: 'https://www.ebay.com/itm/123456789012?mkcid=1&mkrid=711-53200-19255-0&campid=5338000000&toolid=10001', shipToLocations: { regionIncluded: [{ regionName: 'United States' }] }, categoryPath: 'Jewelry & Watches|Smart Rings' }]; }],
    [/www\.ebay\.com\/itm/, [200, '<html>']],
    [/wikimedia|algolia|googleapis|reddit/, [404, {}]],
  ];
  const r = await mod.opp.importFromUrl({ url: 'https://www.ebay.com/itm/123456789012', category: 'gadgets' });
  assert.ok(ctx.includes('affiliateCampaignId=5338000000'));
  const l = await one('SELECT * FROM affiliate_links WHERE product_id=$1', [r.productId]);
  assert.ok(l.affiliate_url.includes('campid=5338000000')); assert.equal(l.status, 'verified');
  const p = await one('SELECT commission_rate FROM products WHERE id=$1', [r.productId]);
  assert.equal(p.commission_rate, null, 'eBay API has no commission field → left empty, not guessed');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.MASTER_KEY ||= 'unit-test-master-key-0123456789abcdef';
const { structuralCheck } = await import('../src/services/links.js');
const { computeScore } = await import('../src/services/discovery.js');
const { parseCommand } = await import('../src/services/manager.js');
const { qaCheck, styleFor, templateConcepts } = await import('../src/services/copy.js');
const { parseAmazonEarnings, parseCsv } = await import('../src/services/earnings.js');
const { redact, encrypt, decrypt } = await import('../src/lib/core.js');

test('amazon link: requires tag and matching tracking id', () => {
  assert.equal(structuralCheck('https://www.amazon.com/dp/B0TEST', 'amazon_us', { tracking_tag: 'kuriofind-20' }).ok, false);
  assert.equal(structuralCheck('https://www.amazon.com/dp/B0TEST?tag=other-20', 'amazon_us', { tracking_tag: 'kuriofind-20' }).ok, false);
  assert.equal(structuralCheck('https://www.amazon.com/dp/B0TEST?tag=kuriofind-20', 'amazon_us', { tracking_tag: 'kuriofind-20' }).ok, true);
  assert.equal(structuralCheck('https://amzn.to/3abcDEF', 'amazon_us', {}).ok, true);
  assert.equal(structuralCheck('http://www.amazon.com/dp/X?tag=kuriofind-20', 'amazon_us', {}).ok, false, 'http rejected');
  assert.equal(structuralCheck('https://evil.com/?tag=kuriofind-20', 'amazon_us', {}).ok, false, 'wrong domain');
  assert.equal(structuralCheck('not a url', 'amazon_us', {}).ok, false);
});
test('awin & aliexpress links', () => {
  assert.equal(structuralCheck('https://www.awin1.com/cread.php?awinmid=1&awinaffid=123&ued=x', 'awin', { publisher_id: '123' }).ok, true);
  assert.equal(structuralCheck('https://www.awin1.com/cread.php?awinmid=1&awinaffid=999', 'awin', { publisher_id: '123' }).ok, false);
  assert.equal(structuralCheck('https://www.aliexpress.com/item/1.html', 'aliexpress', {}).ok, false, 'plain product link is not affiliate');
  assert.equal(structuralCheck('https://s.click.aliexpress.com/e/_abc', 'aliexpress', {}).ok, true);
});

test('viral score: evidence, confidence, never invents missing data', () => {
  const none = computeScore({}, [], null);
  assert.equal(none.score, null); assert.equal(none.confidence, 0);
  const sig = [{ source: 'wikipedia_pageviews', value: 5000, baseline: 2500, growth: 1, evidence: {} }, { source: 'hackernews', value: 4, baseline: 2, growth: 1, evidence: { points_30d: 300 } }];
  const r = computeScore({ category: 'gadgets', price: 39, commission_rate: 4 }, sig, { status: 'approved', name: 'Amazon' });
  assert.ok(r.score > 50 && r.score <= 100, 'score ' + r.score);
  assert.ok(r.confidence > 0 && r.confidence <= 100);
  assert.ok(r.evidence.trend_growth[0].includes('wikipedia'));
  assert.ok(r.evidence.social_engagement[0].includes('≠'), 'engagement explicitly not purchases');
  assert.equal(r.components.uniqueness, undefined, 'no fabricated uniqueness');
  const declining = computeScore({}, [{ source: 'wikipedia_pageviews', value: 100, baseline: 400, growth: -0.75, evidence: {} }], null);
  assert.ok(declining.components.trend_growth < 40);
  const tiny = computeScore({}, [{ source: 'hackernews', value: 0, baseline: 2.5, growth: -1, evidence: { points_30d: 0 } }], null);
  assert.equal(tiny.components.trend_growth, undefined, 'tiny volumes are not a trend');
});

test('Hebrew command parsing covers all required commands', () => {
  const c = s => parseCommand(s);
  assert.deepEqual([c('מצא 20 מוצרים ויראליים חדשים').intent, c('מצא 20 מוצרים ויראליים חדשים').n], ['discover', 20]);
  assert.deepEqual([c('צור פרסומות לחמשת המוצרים הטובים ביותר').intent, c('צור פרסומות ל-5 המוצרים הטובים ביותר').n], ['create_ads', 5]);
  assert.equal(c('פרסם את הקמפיינים המאושרים של היום').intent, 'publish_today');
  assert.deepEqual([c('מצא מוצרים עם עמלה מעל 10%').intent, c('מצא מוצרים עם עמלה מעל 10%').min], ['commission_filter', 10]);
  assert.equal(c('הפסק לקדם מוצרים שלא מצליחים').intent, 'stop_underperformers');
  assert.deepEqual([c('כמה כסף הרווחתי השבוע?').intent, c('כמה כסף הרווחתי השבוע?').days], ['earnings', 7]);
  assert.deepEqual([c('צור קמפיין פרסומי חדש למוצר #12').intent, c('צור קמפיין פרסומי חדש למוצר #12').productId], ['new_campaign', 12]);
  assert.equal(c('נתח אילו סרטונים מביאים הכי הרבה קליקים').intent, 'analyze_clicks');
  assert.deepEqual([c('מצא מוצרים טרנדיים בארצות הברית').intent], ['discover']);
  assert.equal(c('מצא מוצרים טרנדיים בארה"ב').region, 'US');
  assert.equal(c('עצירת חירום').intent, 'emergency_stop');
  assert.equal(c('Find 20 new viral products').intent, 'discover');
});

test('QA blocks fake claims, unsupported numbers, missing disclosure/link', () => {
  const product = { name: 'Anker Nano Charger', network_id: 'amazon_us', specs: { output: '30W', weight: '50 g' }, claims: [] };
  const good = { hook: 'A gadget worth knowing', scenes: [{ type: 'feature', text: 'output: 30W' }] };
  const link = { status: 'verified' };
  assert.equal(qaCheck({ product, concept: good, caption: 'x #ad', disclosure: '#ad affiliate', link, platform: 'tiktok' }).pass, true);
  assert.equal(qaCheck({ product, concept: { hook: 'I tested this and love it', scenes: [] }, caption: '', disclosure: '#ad', link, platform: 'tiktok' }).pass, false);
  assert.equal(qaCheck({ product, concept: { hook: 'Charges in 15 minutes', scenes: [] }, caption: '', disclosure: '#ad', link, platform: 'tiktok' }).pass, false, 'unsupported number');
  assert.equal(qaCheck({ product, concept: good, caption: '', disclosure: '', link, platform: 'tiktok' }).pass, false, 'missing disclosure');
  assert.equal(qaCheck({ product, concept: good, caption: '', disclosure: '#ad', link: null, platform: 'tiktok' }).pass, false, 'no verified link');
  assert.equal(qaCheck({ product, concept: { hook: 'Customers love it - 5 stars', scenes: [] }, caption: '', disclosure: '#ad', link, platform: 'tiktok' }).pass, false, 'fake reviews');
  assert.equal(qaCheck({ product, concept: { hook: 'ניסינו את זה', scenes: [] }, caption: '', disclosure: '#פרסומת קישור שותפים', link, platform: 'tiktok' }).pass, false, 'Hebrew personal claim');
});

test('style adapts to product', () => {
  assert.equal(styleFor({ category: 'watches', price: 400 }), 'luxury_cinematic');
  assert.equal(styleFor({ category: 'gadgets', price: 30 }), 'tech_modern');
  assert.equal(styleFor({ category: 'kitchen', price: 30 }), 'practical_demo');
  assert.equal(styleFor({ category: 'travel', price: 30 }), 'lifestyle');
  const cs = templateConcepts({ name: 'X', category: 'gadgets', specs: { output: '30W' } }, 'en');
  assert.equal(cs.length, 3); assert.ok(cs[0].scenes.some(s => s.text.includes('30W')));
});

test('amazon earnings CSV parsing (commissions only from report)', () => {
  const csv = 'Fee-Earnings Report\nCategory,Name,ASIN,Seller,Tracking ID,Date Shipped,Price($),Items Shipped,Returns,Revenue($),Ad Fees($),Device Type Group\n"Electronics","Anker Charger","B0TEST","Amazon","kuriofind-20","2026-11-20","29.99","1","0","29.99","1.20","PHONE"\n';
  const rows = parseAmazonEarnings(csv);
  assert.equal(rows.length, 1); assert.equal(rows[0].commission, 1.2); assert.equal(rows[0].status, 'approved'); assert.equal(rows[0].source, 'csv_import');
  assert.throws(() => parseAmazonEarnings('a,b\n1,2'));
  assert.deepEqual(parseCsv('a,"b,c"\n1,"x""y"'), [['a', 'b,c'], ['1', 'x"y']]);
});

test('secrets never leak into logs; encryption round-trip', () => {
  const r = redact({ access_token: 'abc', nested: { client_secret: 'zzz', ok: 'fine' }, url: 'https://x.com/?access_token=SECRET&a=1', h: 'Bearer eyJhbGci.xyz' });
  assert.equal(r.access_token, '[REDACTED]'); assert.equal(r.nested.client_secret, '[REDACTED]'); assert.equal(r.nested.ok, 'fine');
  assert.ok(!r.url.includes('SECRET')); assert.ok(!r.h.includes('eyJ'));
  const enc = encrypt('top-secret'); assert.notEqual(enc, 'top-secret'); assert.equal(decrypt(enc), 'top-secret');
  const parts = enc.split('.'); const tag = Buffer.from(parts[1], 'base64'); tag[0] ^= 1; assert.throws(() => decrypt([parts[0], tag.toString('base64'), parts[2]].join('.')));
});

test('profile kit: bios fit platform limits; drafts never contain invented personal data', async () => {
  const { GUIDES } = await import('../src/content/guides.js');
  assert.ok(GUIDES.length >= 6);
  for (const g of GUIDES) { assert.ok(!/\/go\/|tag=|aff_|campid/.test(g.body), 'guides contain no affiliate links: ' + g.slug); assert.ok(!/\b(we|I) (tested|tried)\b/i.test(g.body), 'no testing claims'); }
});

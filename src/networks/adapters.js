// Official-API adapters. Each adapter uses ONLY the user's own credentials (encrypted secrets) and returns
// data exactly as the network reports it. No tracking parameter is ever constructed by hand.
import crypto from 'node:crypto';
import { http, getSecret, log, recordIntegration } from '../lib/core.js';
import { one } from '../db.js';

export class NotConfigured extends Error { constructor(msg) { super(msg); this.code = 'NOT_CONFIGURED'; } }
const num = v => (v == null || v === '' ? null : parseFloat(String(v).replace(/[^\d.]/g, '')) || null);

// ---------------- AliExpress (Affiliate API, api-sg.aliexpress.com/sync) ----------------
export function aliSign(params, secret) {
  // Business ("sync") APIs: HMAC-SHA256 over concatenated, key-sorted key+value pairs; uppercase hex.
  const str = Object.keys(params).sort().map(k => k + params[k]).join('');
  return crypto.createHmac('sha256', secret).update(str, 'utf8').digest('hex').toUpperCase();
}
async function aliCall(method, biz) {
  const c = await getSecret('aliexpress_api', { json: true });
  if (!c?.app_key || !c?.app_secret) throw new NotConfigured('חסרים App Key / App Secret של AliExpress (אבטחה → aliexpress_api)');
  const params = { app_key: c.app_key, method, timestamp: String(Date.now()), sign_method: 'sha256', v: '2.0', format: 'json', ...biz };
  params.sign = aliSign(params, c.app_secret);
  const r = await http('https://api-sg.aliexpress.com/sync', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: new URLSearchParams(params).toString() });
  if (r?.error_response) throw new Error(`AliExpress API: ${r.error_response.code} ${r.error_response.msg}`);
  const key = method.replace(/\./g, '_') + '_response';
  const res = r?.[key]?.resp_result;
  if (!res || (res.resp_code && res.resp_code !== 200)) throw new Error(`AliExpress API: ${res?.resp_msg || 'תשובה לא צפויה'}`);
  return res.result;
}
export const aliexpress = {
  id: 'aliexpress',
  matches: u => /(^|\.)aliexpress\.(com|us)$/.test(u.hostname) && u.hostname !== 's.click.aliexpress.com',
  productId: u => (u.pathname.match(/\/item\/(\d+)\.html/) || [])[1],
  async product(url, { shipTo = 'US' } = {}) {
    const net = await one(`SELECT tracking_tag FROM affiliate_networks WHERE id='aliexpress'`);
    const pid = this.productId(new URL(url));
    if (!pid) throw new Error('לא זוהה מזהה מוצר בקישור AliExpress (פורמט /item/123.html)');
    const res = await aliCall('aliexpress.affiliate.productdetail.get', { product_ids: pid, target_currency: 'USD', target_language: 'EN', ship_to_country: shipTo, ...(net?.tracking_tag ? { tracking_id: net.tracking_tag } : {}) });
    const p = res?.products?.product?.[0];
    if (!p) throw new Error('המוצר לא נמצא בתוכנית השותפים (ייתכן שאינו מזכה בעמלה)');
    return {
      external_id: String(p.product_id), name: p.product_title, merchant: 'AliExpress', merchant_domain: 'aliexpress.com', original_url: p.product_detail_url || url,
      price: num(p.target_sale_price ?? p.sale_price), currency: p.target_sale_price_currency || 'USD',
      commission_rate: num(p.commission_rate), commission_source: 'aliexpress_api', images: [p.product_main_image_url, ...(p.product_small_image_urls?.string || [])].filter(Boolean).slice(0, 5), image_rights: 'merchant_feed',
      category_name: p.second_level_category_name || p.first_level_category_name,
      merchant_data: { rating_pct: num(p.evaluate_rate), sales_volume: p.lastest_volume ?? null, ship_to: [shipTo], ship_days: p.ship_to_days ?? null, shop_url: p.shop_url, source: 'aliexpress.affiliate.productdetail.get', fetched_at: new Date().toISOString() },
      affiliate_url: p.promotion_link || null,
    };
  },
  async link(url) {
    const net = await one(`SELECT tracking_tag FROM affiliate_networks WHERE id='aliexpress'`);
    if (!net?.tracking_tag) throw new NotConfigured('הגדר את ה-Tracking ID האמיתי שלך ב-AliExpress Portals בעמוד רשתות שותפים');
    const res = await aliCall('aliexpress.affiliate.link.generate', { promotion_link_type: '0', source_values: url, tracking_id: net.tracking_tag });
    const l = res?.promotion_links?.promotion_link?.[0]?.promotion_link;
    if (!l) throw new Error('AliExpress לא החזיר קישור (ייתכן שהמוצר לא מזכה בעמלה)');
    return l;
  },
};

// ---------------- eBay (Browse API + EPN campaign) ----------------
let ebayToken = null;
async function ebayAuth() {
  const c = await getSecret('ebay_api', { json: true });
  if (!c?.client_id || !c?.client_secret || !c?.campaign_id) throw new NotConfigured('חסרים Client ID / Secret של eBay Developers ו-EPN Campaign ID (אבטחה → ebay_api)');
  if (ebayToken && ebayToken.exp > Date.now() + 60000) return { c, token: ebayToken.v };
  const t = await http('https://api.ebay.com/identity/v1/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: 'Basic ' + Buffer.from(`${c.client_id}:${c.client_secret}`).toString('base64') }, body: 'grant_type=client_credentials&scope=' + encodeURIComponent('https://api.ebay.com/oauth/api_scope') });
  ebayToken = { v: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  return { c, token: t.access_token };
}
export const ebay = {
  id: 'ebay',
  matches: u => /(^|\.)ebay\.(com|co\.uk|de|fr|it|es|ca|com\.au|at|ch|ie|nl|be|pl)$/.test(u.hostname) && /\/itm\//.test(u.pathname),
  async product(url, { shipTo = 'US' } = {}) {
    const { c, token } = await ebayAuth();
    const legacy = (new URL(url).pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,15})/) || [])[1];
    if (!legacy) throw new Error('לא זוהה מספר פריט eBay בקישור');
    const it = await http(`https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${legacy}`, { headers: { authorization: `Bearer ${token}`, 'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US', 'X-EBAY-C-ENDUSERCTX': `affiliateCampaignId=${c.campaign_id},contextualLocation=country=${shipTo}` } });
    return {
      external_id: it.itemId, name: it.title, merchant: `eBay · ${it.seller?.username || ''}`.trim(), merchant_domain: 'ebay.com', original_url: it.itemWebUrl,
      price: num(it.price?.value), currency: it.price?.currency || 'USD', commission_rate: null, commission_source: null,
      images: [it.image?.imageUrl, ...(it.additionalImages || []).map(i => i.imageUrl)].filter(Boolean).slice(0, 5), image_rights: 'merchant_feed',
      category_name: it.categoryPath,
      merchant_data: { rating_pct: num(it.seller?.feedbackPercentage), feedback_score: it.seller?.feedbackScore ?? null, condition: it.condition, ship_to: (it.shipToLocations?.regionIncluded || []).map(r => r.regionName), ship_options: (it.shippingOptions || []).slice(0, 2).map(s => ({ cost: s.shippingCost?.value, min: s.minEstimatedDeliveryDate, max: s.maxEstimatedDeliveryDate })), source: 'buy.browse.getItemByLegacyId', fetched_at: new Date().toISOString() },
      affiliate_url: it.itemAffiliateWebUrl || null,
    };
  },
  async link(url) { const p = await this.product(url); if (!p.affiliate_url) throw new Error('eBay לא החזיר itemAffiliateWebUrl — בדוק את ה-Campaign ID'); return p.affiliate_url; },
};

// ---------------- Awin (Link Builder API) ----------------
export const awin = {
  id: 'awin',
  needs: 'advertiserId',
  async link(url, { advertiserId } = {}) {
    const c = await getSecret('awin_api', { json: true });
    if (!c?.publisher_id || !c?.token) throw new NotConfigured('חסרים Publisher ID / API token של Awin');
    if (!advertiserId) throw new Error('חסר Advertiser ID של המותג ב-Awin (מופיע בעמוד התוכנית)');
    const r = await http(`https://api.awin.com/publishers/${c.publisher_id}/linkbuilder/generate`, { method: 'POST', headers: { authorization: `Bearer ${c.token}` }, json: { advertiserId: +advertiserId, destinationUrl: url } });
    if (!r?.url) throw new Error('Awin לא החזיר קישור' + (r?.destinationUrl === 'deeplinkNotPermitted' ? ' (המותג לא מאפשר deep link)' : ''));
    return r.url;
  },
};

// ---------------- impact.com (TrackingLinks API) ----------------
export const impact = {
  id: 'impact',
  needs: 'programId',
  async link(url, { programId } = {}) {
    const c = await getSecret('impact_api', { json: true });
    if (!c?.account_sid || !c?.auth_token) throw new NotConfigured('חסרים Account SID / Auth Token של impact.com');
    if (!programId) throw new Error('חסר Program ID של המותג ב-impact.com');
    const r = await http(`https://api.impact.com/Mediapartners/${c.account_sid}/Programs/${programId}/TrackingLinks?DeepLink=${encodeURIComponent(url)}`, { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${c.account_sid}:${c.auth_token}`).toString('base64'), accept: 'application/json' } });
    if (!r?.TrackingURL) throw new Error('impact.com לא החזיר TrackingURL');
    return r.TrackingURL;
  },
};

export const ADAPTERS = { aliexpress, ebay, awin, impact };

export function detectNetwork(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (aliexpress.matches(u)) return 'aliexpress';
  if (ebay.matches(u)) return 'ebay';
  if (/(^|\.)amazon\.[a-z.]+$/.test(u.hostname) || /^amzn\./.test(u.hostname)) return 'amazon_us';
  return null;
}

export async function testAdapter(id) {
  try {
    if (id === 'aliexpress') await aliCall('aliexpress.affiliate.category.get', {});
    else if (id === 'ebay') await ebayAuth();
    else return { ok: null, note: 'בדיקה מתבצעת ביצירת קישור ראשון' };
    await recordIntegration(`${id}_api`, 'verified', 'קריאת API אמיתית הצליחה');
    return { ok: true };
  } catch (e) {
    await recordIntegration(`${id}_api`, e.code === 'NOT_CONFIGURED' ? 'requires_action' : 'requires_action', e.message);
    await log('affiliate_network', 'adapter_test_failed', `${id}: ${e.message}`, {}, 'warn');
    return { ok: false, error: e.message };
  }
}

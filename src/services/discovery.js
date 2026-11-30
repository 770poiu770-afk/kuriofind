// Product Discovery Engine + VIRAL PRODUCT SCORE (0-100).
// Only authorized sources: documented public APIs (Wikimedia, HN Algolia), APIs with the user's own keys
// (YouTube Data API, Reddit OAuth), and affiliate network feeds after approval. No scraping.
// Every score carries its evidence and a confidence level; missing data lowers confidence, never gets invented.
import { q, one, many, getSetting } from '../db.js';
import { http, log, slugify, getSecret, assertRunning } from '../lib/core.js';

const UA = { 'user-agent': 'KuriofindDiscovery/1.0 (contact: see kuriofind.com/contact)' };

// ---------------- Sources ----------------
const isoDay = d => d.toISOString().slice(0, 10).replace(/-/g, '');

export const sources = {
  // Wikipedia article pageviews: a public, documented proxy for search/interest. https://wikimedia.org/api/rest_v1/
  async wikipedia(term, article) {
    const title = encodeURIComponent((article || term).replace(/ /g, '_'));
    const end = new Date(Date.now() - 86400000), start = new Date(Date.now() - 36 * 86400000);
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${title}/daily/${isoDay(start)}/${isoDay(end)}`;
    try {
      const d = await http(url, { headers: UA, retries: 1 });
      const v = (d.items || []).map(i => i.views);
      if (v.length < 14) return null;
      const last7 = v.slice(-7).reduce((a, b) => a + b, 0) / 7;
      const prior = v.slice(0, -7); const base = prior.reduce((a, b) => a + b, 0) / prior.length;
      return { source: 'wikipedia_pageviews', metric: 'daily_views', value: Math.round(last7), baseline: Math.round(base), growth: base ? last7 / base - 1 : null, url: `https://en.wikipedia.org/wiki/${title}`, evidence: { series: v } };
    } catch (e) { if (e.status === 404) return null; throw e; }
  },

  // Hacker News (Algolia) — tech/gadget community discussion volume. https://hn.algolia.com/api
  async hackernews(term) {
    const now = Math.floor(Date.now() / 1000), d30 = now - 30 * 86400, d90 = now - 90 * 86400;
    const base = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(`"${term}"`)}&tags=story&hitsPerPage=50`;
    const recent = await http(`${base}&numericFilters=created_at_i>${d30}`, { headers: UA });
    const older = await http(`${base}&numericFilters=created_at_i>${d90},created_at_i<${d30}`, { headers: UA });
    const pts = (recent.hits || []).reduce((a, h) => a + (h.points || 0), 0);
    const rc = recent.nbHits || 0, oc = (older.nbHits || 0) / 2; // older window is 60 days → per-30d
    if (!rc && !oc) return null;
    return { source: 'hackernews', metric: 'stories_30d', value: rc, baseline: oc, growth: oc ? rc / oc - 1 : (rc ? 1 : 0), url: `https://hn.algolia.com/?q=${encodeURIComponent(term)}`, evidence: { points_30d: pts, top: (recent.hits || []).slice(0, 3).map(h => ({ title: h.title, points: h.points, url: `https://news.ycombinator.com/item?id=${h.objectID}` })) } };
  },

  // YouTube Data API v3 with the user's own API key: recent video volume + views on top results.
  async youtube(term) {
    const key = await getSecret('youtube_api_key');
    if (!key) return null;
    const after = new Date(Date.now() - 14 * 86400000).toISOString();
    const prevAfter = new Date(Date.now() - 28 * 86400000).toISOString();
    const s = await http(`https://www.googleapis.com/youtube/v3/search?part=id&type=video&maxResults=25&order=viewCount&publishedAfter=${after}&q=${encodeURIComponent(term)}&key=${key}`);
    const p = await http(`https://www.googleapis.com/youtube/v3/search?part=id&type=video&maxResults=1&publishedAfter=${prevAfter}&publishedBefore=${after}&q=${encodeURIComponent(term)}&key=${key}`);
    const ids = (s.items || []).map(i => i.id.videoId).filter(Boolean);
    let views = 0, likes = 0, comments = 0;
    if (ids.length) {
      const st = await http(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.join(',')}&key=${key}`);
      for (const v of st.items || []) { views += +v.statistics.viewCount || 0; likes += +v.statistics.likeCount || 0; comments += +v.statistics.commentCount || 0; }
    }
    const recentTotal = s.pageInfo?.totalResults || 0, prevTotal = p.pageInfo?.totalResults || 0;
    return { source: 'youtube', metric: 'videos_14d', value: recentTotal, baseline: prevTotal, growth: prevTotal ? recentTotal / prevTotal - 1 : null, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(term)}`, evidence: { top_video_views_14d: views, likes, comments, sample: ids.slice(0, 5), note: 'totalResults של YouTube הוא הערכה גסה' } };
  },

  // Reddit (requires the user's own Reddit app credentials; OAuth client_credentials).
  async reddit(term) {
    const creds = await getSecret('reddit_app', { json: true });
    if (!creds) return null;
    const tok = await http('https://www.reddit.com/api/v1/access_token', { method: 'POST', body: 'grant_type=client_credentials', headers: { authorization: 'Basic ' + Buffer.from(`${creds.client_id}:${creds.client_secret}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded', ...UA } });
    const r = await http(`https://oauth.reddit.com/search?q=${encodeURIComponent(`"${term}"`)}&sort=top&t=month&limit=50&type=link`, { headers: { authorization: `Bearer ${tok.access_token}`, ...UA } });
    const posts = r.data?.children || [];
    if (!posts.length) return null;
    const score = posts.reduce((a, p) => a + (p.data.score || 0), 0), cm = posts.reduce((a, p) => a + (p.data.num_comments || 0), 0);
    return { source: 'reddit', metric: 'posts_30d', value: posts.length, baseline: null, growth: null, url: `https://www.reddit.com/search/?q=${encodeURIComponent(term)}`, evidence: { upvotes: score, comments: cm, top: posts.slice(0, 3).map(p => ({ title: p.data.title, sub: p.data.subreddit, score: p.data.score })) } };
  },
};

// How well a category lends itself to short-form demo video (editorial heuristic, shown as such).
const AD_POTENTIAL = { gadgets: 85, smart_home: 75, kitchen: 85, beauty: 70, travel: 75, accessories: 65, home_improvement: 70, lifestyle: 60, everyday: 70, watches: 70 };

export const WEIGHTS = { trend_growth: 0.2, search_interest: 0.15, social_engagement: 0.15, uniqueness: 0.08, commission: 0.15, merchant_reliability: 0.1, price: 0.05, competition: 0.05, ad_potential: 0.07 };

const clamp = x => Math.max(0, Math.min(100, x));

// Pure scoring function (unit-tested). signals: array of source results; product: db row; net: network row.
export function computeScore(product, signals, net) {
  const c = {}; const ev = {};
  const by = s => signals.find(x => x && x.source === s);
  const wiki = by('wikipedia_pageviews'), hn = by('hackernews'), yt = by('youtube'), rd = by('reddit');

  // Ignore growth from tiny volumes (e.g. 2 → 4 stories) — it is noise, not a trend.
  const MIN_VOL = { wikipedia_pageviews: 30, hackernews: 6, youtube: 10 };
  const growths = [wiki, yt, hn].filter(s => s && s.growth != null && Number.isFinite(s.growth) && ((s.value || 0) + (s.baseline || 0)) >= (MIN_VOL[s.source] || 0) * (s.source === 'wikipedia_pageviews' ? 2 : 1));
  if (growths.length) {
    // Use a damped average; +100% growth → ~85 points; flat → 40; decline → lower.
    const g = growths.reduce((a, s) => a + Math.max(-1, Math.min(3, s.growth)), 0) / growths.length;
    c.trend_growth = clamp(40 + 45 * Math.tanh(g * 1.2));
    ev.trend_growth = growths.map(s => `${s.source}: ${(s.growth * 100).toFixed(0)}% (${s.baseline} → ${s.value})`);
  }
  if (wiki) { c.search_interest = clamp(Math.log10(Math.max(1, wiki.value)) * 25); ev.search_interest = [`Wikipedia: ~${wiki.value} צפיות ביום (ממוצע 7 ימים)`]; }
  const eng = [];
  if (yt?.evidence?.top_video_views_14d != null) eng.push(clamp(Math.log10(Math.max(1, yt.evidence.top_video_views_14d)) * 13));
  if (hn) eng.push(clamp(Math.log10(1 + (hn.evidence.points_30d || 0)) * 30));
  if (rd) eng.push(clamp(Math.log10(1 + (rd.evidence.upvotes || 0)) * 22));
  if (eng.length) { c.social_engagement = eng.reduce((a, b) => a + b, 0) / eng.length; ev.social_engagement = ['מעורבות ≠ רכישות. ' + [yt && `YouTube: ${yt.evidence.top_video_views_14d} צפיות ב-14 יום`, hn && `HN: ${hn.evidence.points_30d} נקודות`, rd && `Reddit: ${rd.evidence.upvotes} הצבעות`].filter(Boolean).join(' · ')]; }
  if (product.specs?.uniqueness != null) { c.uniqueness = clamp(product.specs.uniqueness); ev.uniqueness = ['הוזן ידנית/על ידי סוכן המחקר']; }
  const rate = product.commission_rate, price = product.price;
  if (rate != null && price != null) {
    const perSale = product.commission_amount ?? price * rate / 100;
    c.commission = clamp(rate * 4 + Math.log10(1 + perSale) * 25);
    ev.commission = [`${rate}% × $${price} ≈ $${perSale.toFixed(2)} למכירה (הערכה, לפני ביטולים)`];
  }
  if (net) {
    c.merchant_reliability = net.status === 'approved' ? 85 : net.status === 'active_under_review' ? 75 : net.status === 'pending_approval' || net.status === 'applied' ? 60 : 45;
    ev.merchant_reliability = [`${net.name}: ${net.status}`];
  }
  if (price != null) { c.price = price >= 15 && price <= 80 ? 90 : price < 15 ? 55 : price <= 200 ? 65 : 40; ev.price = [`$${price} (טווח קנייה אימפולסיבית: $15–80)`]; }
  if (yt && yt.value != null) { c.competition = clamp(100 - Math.log10(1 + yt.value) * 18); ev.competition = [`~${yt.value} סרטונים חדשים ב-14 יום (פחות = פחות תחרות)`]; }
  if (product.category && AD_POTENTIAL[product.category] != null) { c.ad_potential = AD_POTENTIAL[product.category]; ev.ad_potential = ['הערכה עריכתית לפי קטגוריה']; }

  const present = Object.keys(c);
  const wSum = present.reduce((a, k) => a + WEIGHTS[k], 0);
  const score = wSum ? present.reduce((a, k) => a + c[k] * WEIGHTS[k], 0) / wSum : null;
  const independentSources = [wiki, hn, yt, rd].filter(Boolean).length;
  const confidence = Math.round(100 * wSum * Math.min(1, 0.4 + 0.2 * independentSources));
  // Without at least one real trend/demand source there is no 'viral' score — only partial attributes.
  const viral = independentSources > 0 && score != null ? Math.round(score) : null;
  return { score: viral, confidence: viral == null ? 0 : confidence, components: c, evidence: ev, coverage: Math.round(wSum * 100), sources: independentSources };
}

export async function collectSignals(term, article) {
  const out = []; const errors = [];
  for (const [name, fn] of Object.entries(sources)) {
    try { const r = name === 'wikipedia' ? await fn(term, article) : await fn(term); if (r) out.push(r); }
    catch (e) { errors.push({ source: name, error: e.message }); }
  }
  return { signals: out, errors };
}

export async function scoreProduct(productId) {
  await assertRunning();
  const p = await one('SELECT * FROM products WHERE id=$1', [productId]);
  const net = p.network_id ? await one('SELECT * FROM affiliate_networks WHERE id=$1', [p.network_id]) : null;
  const term = p.specs?.trend_term || p.name;
  const { signals, errors } = await collectSignals(term, p.specs?.wikipedia_article);
  for (const s of signals) {
    await q('INSERT INTO trend_signals(product_id,term,source,metric,value,baseline,growth,url,evidence) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [productId, term, s.source, s.metric, s.value, s.baseline, s.growth, s.url, JSON.stringify(s.evidence || {})]);
  }
  const r = computeScore(p, signals, net);
  const min = (await getSetting('discovery', {})).min_score_to_qualify ?? 55;
  const hasAffiliate = !!p.network_id && (p.commission_rate != null || p.commission_amount != null);
  let status = p.status;
  if (p.status === 'candidate' && r.score != null && r.score >= min && hasAffiliate) status = 'qualified';
  await q('UPDATE products SET viral_score=$2, score_confidence=$3, score_breakdown=$4, status=$5, updated_at=now() WHERE id=$1',
    [productId, r.score, r.confidence, JSON.stringify({ ...r, term, errors, signals: signals.map(s => ({ source: s.source, metric: s.metric, value: s.value, baseline: s.baseline, growth: s.growth, url: s.url })) }), status]);
  await log('viral_trend', 'score', `ציון ויראליות ל"${p.name}": ${r.score ?? '—'} (ביטחון ${r.confidence}%)`, { sources: r.sources, errors: errors.length });
  return r;
}

// Seed list of product types per category used for discovery when no network feed is connected yet.
export const SEED_TERMS = {
  gadgets: ['magnetic power bank', 'mini projector', 'smart ring', 'gan charger', 'mechanical keyboard', 'e-ink tablet'],
  smart_home: ['robot vacuum', 'smart plug', 'video doorbell', 'smart bird feeder'],
  kitchen: ['air fryer', 'portable blender', 'milk frother', 'electric gooseneck kettle'],
  beauty: ['red light therapy mask', 'hair dryer brush', 'led mirror'],
  travel: ['packing cubes', 'airtag wallet', 'travel adapter'],
  accessories: ['magsafe wallet', 'apple watch band'],
  everyday: ['label maker', 'smart water bottle', 'sunrise alarm clock'],
};

const WIKI_ARTICLE = { 'robot vacuum': 'Robotic vacuum cleaner', 'air fryer': 'Air fryer', 'smart ring': 'Smart ring', 'mini projector': 'Handheld projector', 'mechanical keyboard': 'Keyboard technology', 'e-ink tablet': 'E-reader', 'video doorbell': 'Smart doorbell', 'smart plug': 'Smart plug', 'label maker': 'Label printer', 'sunrise alarm clock': 'Dawn simulation', 'milk frother': 'Milk frother', 'packing cubes': 'Packing cube', 'gan charger': 'Gallium nitride', 'portable blender': 'Blender' };

// Discovery run: scans seed terms + watch terms, records trend evidence, and adds the strongest as candidate
// product *types*. A candidate becomes a promotable product only after it is matched to a concrete
// merchant listing with an approved affiliate link.
export async function discover({ limit = 20, category, region = 'US' } = {}) {
  await assertRunning();
  const cfg = await getSetting('discovery', {});
  let terms = Object.entries(SEED_TERMS).filter(([c]) => !category || c === category).flatMap(([c, ts]) => ts.map(t => ({ term: t, category: c })));
  for (const t of cfg.watch_terms || []) terms.push({ term: t, category: category || 'everyday' });
  const results = [];
  for (const { term, category: cat } of terms) {
    const { signals, errors } = await collectSignals(term, WIKI_ARTICLE[term]);
    const r = computeScore({ category: cat, specs: {} }, signals, null);
    results.push({ term, category: cat, ...r, signals, errors });
  }
  results.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const top = results.filter(r => r.score != null).slice(0, limit);
  let added = 0;
  for (const r of top) {
    const slug = slugify(r.term);
    const exists = await one('SELECT id FROM products WHERE slug=$1', [slug]);
    let id = exists?.id;
    if (!exists) {
      const row = await one(`INSERT INTO products(slug,name,category,status,source,specs) VALUES ($1,$2,$3,'candidate','discovery',$4) RETURNING id`,
        [slug, r.term.replace(/\b\w/g, m => m.toUpperCase()), r.category, JSON.stringify({ trend_term: r.term, wikipedia_article: WIKI_ARTICLE[r.term], is_product_type: true })]);
      id = row.id; added++;
    }
    for (const s of r.signals) await q('INSERT INTO trend_signals(product_id,term,source,metric,value,baseline,growth,url,evidence) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, r.term, s.source, s.metric, s.value, s.baseline, s.growth, s.url, JSON.stringify(s.evidence || {})]);
    await q('UPDATE products SET viral_score=$2, score_confidence=$3, score_breakdown=$4, updated_at=now() WHERE id=$1', [id, r.score, r.confidence, JSON.stringify({ ...r, term: r.term, signals: r.signals.map(s => ({ source: s.source, value: s.value, baseline: s.baseline, growth: s.growth, url: s.url })) })]);
  }
  await log('product_research', 'discover', `סריקת גילוי: ${results.length} מונחים נבדקו, ${added} מועמדים חדשים`, { region, category, top: top.slice(0, 5).map(t => [t.term, t.score, t.confidence]) });
  return { scanned: results.length, added, top: top.map(({ signals, ...x }) => x) };
}

export async function topProducts({ limit = 20, minCommission } = {}) {
  return many(`SELECT p.*, n.name network_name, n.status network_status,
      (SELECT count(*) FROM affiliate_links l WHERE l.product_id=p.id AND l.status='verified')::int verified_links
    FROM products p LEFT JOIN affiliate_networks n ON n.id=p.network_id
    WHERE ($2::numeric IS NULL OR p.commission_rate >= $2) AND p.status NOT IN ('rejected')
    ORDER BY p.viral_score DESC NULLS LAST LIMIT $1`, [limit, minCommission ?? null]);
}

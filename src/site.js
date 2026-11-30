// Public branded website (SSR). Product pages only show buy buttons with VERIFIED affiliate links.
import { many, one, getSetting } from './db.js';
import { BRAND } from './lib/brand.js';
import { esc } from './lib/render.js';
import { AMAZON_STATEMENT, DISCLOSURE } from './services/copy.js';
import { publicBaseUrl } from './lib/core.js';

const C = BRAND.colors;
const CATS = { gadgets: 'Gadgets', smart_home: 'Smart Home', kitchen: 'Kitchen', beauty: 'Beauty & Care', travel: 'Travel', accessories: 'Accessories', everyday: 'Everyday', lifestyle: 'Lifestyle', home_improvement: 'Home Improvement' };

function layout({ title, description, body, path = '/' }) {
  const t = title ? `${title} · Kuriofind` : 'Kuriofind — Curious finds, worth discovering';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t)}</title><meta name="description" content="${esc(description || BRAND.taglineEn)}">
<link rel="canonical" href="${publicBaseUrl()}${path}"><meta property="og:title" content="${esc(t)}"><meta property="og:image" content="${publicBaseUrl()}/brand/og-1200x630.png"><meta property="og:type" content="website">
<link rel="icon" href="/brand/favicon-64.png"><link rel="preconnect" href="https://fonts.googleapis.com">
<style>
:root{--ink:${C.ink};--night:${C.night};--panel:${C.panel};--line:${C.line};--violet:${C.violet};--coral:${C.coral};--amber:${C.amber};--mist:${C.mist};--slate:${C.slate}}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--mist);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
header{border-bottom:1px solid var(--line);position:sticky;top:0;background:rgba(10,14,26,.85);backdrop-filter:blur(10px);z-index:5}
header .wrap{display:flex;align-items:center;gap:24px;height:64px}.logo{display:flex;align-items:center;gap:10px;text-decoration:none;font-weight:800;font-size:22px;letter-spacing:-.5px}.logo img{width:32px;height:32px}.logo b{color:var(--coral)}
nav{display:flex;gap:18px;margin-inline-start:auto;font-size:14px;color:var(--slate)}nav a{text-decoration:none}nav a:hover{color:var(--mist)}
.hero{padding:72px 0 40px}.hero h1{font-size:clamp(34px,5vw,56px);line-height:1.08;margin:0 0 16px;letter-spacing:-1.5px}.hero h1 span{background:linear-gradient(90deg,var(--violet),var(--coral));-webkit-background-clip:text;color:transparent}.hero p{color:var(--slate);font-size:18px;max-width:620px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:18px;margin:24px 0 56px}
.card{background:var(--night);border:1px solid var(--line);border-radius:18px;overflow:hidden;text-decoration:none;display:flex;flex-direction:column;transition:transform .15s,border-color .15s}.card:hover{transform:translateY(-3px);border-color:var(--violet)}
.card .img{aspect-ratio:1;background:linear-gradient(135deg,#1b2140,#2a1b3d);display:grid;place-items:center;font-size:44px}.card .img img{width:100%;height:100%;object-fit:contain;background:#fff}
.card .b{padding:14px 16px}.card h3{margin:0 0 6px;font-size:16px}.muted{color:var(--slate);font-size:13px}.pill{display:inline-block;padding:2px 10px;border-radius:99px;background:rgba(123,97,255,.15);color:#b9abff;font-size:12px}
.btn{display:inline-block;background:var(--coral);color:#fff;padding:12px 22px;border-radius:99px;text-decoration:none;font-weight:700}.btn.ghost{background:transparent;border:1px solid var(--line)}
.disc{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 14px;font-size:13px;color:var(--slate)}
.prose{max-width:760px;padding:40px 0 80px}.prose h1{letter-spacing:-1px}
footer{border-top:1px solid var(--line);padding:32px 0;color:var(--slate);font-size:13px}footer .wrap{display:flex;flex-wrap:wrap;gap:16px;justify-content:space-between}
table.cmp{width:100%;border-collapse:collapse;margin:20px 0}table.cmp td,table.cmp th{border-bottom:1px solid var(--line);padding:10px;text-align:start}
video{width:100%;max-width:360px;border-radius:16px;border:1px solid var(--line)}
</style></head><body>
<header><div class="wrap"><a class="logo" href="/"><img src="/brand/favicon-64.png" alt=""><span>kurio<b>find</b></span></a>
<nav><a href="/trending">Trending</a><a href="/collections">Collections</a><a href="/disclosure">Disclosure</a><a href="/contact">Contact</a></nav></div></header>
<main class="wrap">${body}</main>
<footer><div class="wrap"><div>© ${new Date().getFullYear()} Kuriofind. ${esc(DISCLOSURE.en.web)}</div><div><a href="/privacy">Privacy</a> · <a href="/cookies">Cookies</a> · <a href="/disclosure">Affiliate disclosure</a> · <a href="/terms">Terms</a></div></div></footer>
</body></html>`;
}

const CAT_EMOJI = { gadgets: '🔌', smart_home: '🏠', kitchen: '🍳', beauty: '✨', travel: '🧳', accessories: '⌚', everyday: '💡', lifestyle: '🌿', home_improvement: '🛠️' };

async function publicProducts(where = '', params = []) {
  return many(`SELECT p.*, l.slug link_slug FROM products p JOIN LATERAL (SELECT slug FROM affiliate_links WHERE product_id=p.id AND status='verified' ORDER BY last_checked DESC LIMIT 1) l ON true
    WHERE p.status IN ('approved','promoting','qualified') AND NOT coalesce((p.specs->>'is_product_type')::boolean,false) ${where} ORDER BY p.viral_score DESC NULLS LAST LIMIT 60`, params);
}

function card(p) {
  const img = (p.images || [])[0];
  return `<a class="card" href="/p/${esc(p.slug)}"><div class="img">${img ? `<img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy">` : CAT_EMOJI[p.category] || '🔎'}</div>
  <div class="b"><span class="pill">${esc(CATS[p.category] || p.category || 'Find')}</span><h3>${esc(p.name)}</h3><div class="muted">${p.merchant ? 'at ' + esc(p.merchant) : ''}</div></div></a>`;
}

export async function renderSite(path, query = {}) {
  const biz = await getSetting('business', {});
  if (path === '/' || path === '/trending') {
    const ps = await publicProducts();
    return layout({ path, body: `<section class="hero"><h1>Curious finds, <span>worth discovering.</span></h1><p>Kuriofind spots useful gadgets, smart-home upgrades and everyday products that are getting attention — and explains what they actually do.</p></section>
      <div class="disc">${esc(DISCLOSURE.en.web)} ${ps.some(p => p.network_id === 'amazon_us') ? esc(AMAZON_STATEMENT) : ''}</div>
      <h2>Trending finds</h2>${ps.length ? `<div class="grid">${ps.map(card).join('')}</div>` : '<p class="muted" style="margin:24px 0 80px">New finds are on the way.</p>'}` });
  }
  if (path === '/collections') {
    const counts = await many(`SELECT category, count(*)::int n FROM products WHERE status IN ('approved','promoting','qualified') AND EXISTS (SELECT 1 FROM affiliate_links l WHERE l.product_id=products.id AND l.status='verified') GROUP BY 1`);
    return layout({ path, title: 'Collections', body: `<div class="prose"><h1>Collections</h1><div class="grid">${Object.entries(CATS).map(([k, v]) => `<a class="card" href="/collections/${k}"><div class="img">${CAT_EMOJI[k]}</div><div class="b"><h3>${v}</h3><div class="muted">${counts.find(c => c.category === k)?.n || 0} finds</div></div></a>`).join('')}</div></div>` });
  }
  const mc = path.match(/^\/collections\/([a-z_]+)$/);
  if (mc && CATS[mc[1]]) {
    const ps = await publicProducts('AND p.category=$1', [mc[1]]);
    return layout({ path, title: CATS[mc[1]], body: `<div class="prose" style="max-width:none"><h1>${CATS[mc[1]]}</h1><div class="disc">${esc(DISCLOSURE.en.web)}</div><div class="grid">${ps.map(card).join('') || '<p class="muted">Coming soon.</p>'}</div><p><a href="/compare?ids=${ps.slice(0, 3).map(p => p.id).join(',')}">Compare top picks →</a></p></div>` });
  }
  const mp = path.match(/^\/p\/([\w-]+)$/);
  if (mp) {
    const [p] = await publicProducts('AND p.slug=$1', [mp[1]]);
    if (!p) return null;
    const vid = await one(`SELECT file_path FROM creatives WHERE product_id=$1 AND kind='video' AND qa_status='passed' ORDER BY approved_by_user DESC, id DESC LIMIT 1`, [p.id]);
    const specs = Object.entries(p.specs || {}).filter(([k, v]) => !['trend_term', 'wikipedia_article', 'uniqueness', 'is_product_type'].includes(k) && typeof v !== 'object');
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description || undefined, image: (p.images || [])[0], brand: p.merchant || undefined };
    return layout({ path, title: p.name, description: p.description, body: `<div class="prose" style="max-width:980px"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:32px;align-items:start">
      <div>${(p.images || [])[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.name)}" style="width:100%;border-radius:18px;background:#fff">` : ''}${vid ? `<video src="${esc(vid.file_path)}" controls playsinline muted loop style="margin-top:16px"></video>` : ''}</div>
      <div><span class="pill">${esc(CATS[p.category] || '')}</span><h1>${esc(p.name)}</h1><p>${esc(p.description || '')}</p>
      ${specs.length ? `<table class="cmp">${specs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
      <p class="muted">Price and availability are set by ${esc(p.merchant || 'the merchant')} and can change; check the current price on their site.</p>
      <a class="btn" href="/go/${esc(p.link_slug)}" rel="sponsored nofollow noopener" target="_blank">Check price at ${esc(p.merchant || 'merchant')} ↗</a>
      <p class="disc" style="margin-top:20px">${esc(DISCLOSURE.en.web)}${p.network_id === 'amazon_us' ? ' ' + esc(AMAZON_STATEMENT) : ''} Visuals in our videos are AI-generated. We describe products from the merchant's published specifications; we have not personally tested this item unless stated.</p></div></div></div>
      <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` });
  }
  if (path === '/compare') {
    const ids = String(query.ids || '').split(',').map(Number).filter(Boolean).slice(0, 4);
    const ps = ids.length ? await publicProducts('AND p.id = ANY($1)', [ids]) : [];
    const keys = [...new Set(ps.flatMap(p => Object.keys(p.specs || {}).filter(k => !['trend_term', 'wikipedia_article', 'uniqueness', 'is_product_type'].includes(k))))];
    return layout({ path, title: 'Compare', body: `<div class="prose" style="max-width:none"><h1>Compare</h1>${ps.length ? `<table class="cmp"><tr><th></th>${ps.map(p => `<th><a href="/p/${p.slug}">${esc(p.name)}</a></th>`).join('')}</tr>${keys.map(k => `<tr><th>${esc(k)}</th>${ps.map(p => `<td>${esc(p.specs?.[k] ?? '—')}</td>`).join('')}</tr>`).join('')}<tr><th></th>${ps.map(p => `<td><a class="btn" href="/go/${p.link_slug}" rel="sponsored nofollow noopener" target="_blank">Check price ↗</a></td>`).join('')}</tr></table>` : '<p class="muted">Pick products from a collection to compare.</p>'}<p class="disc">${esc(DISCLOSURE.en.web)}</p></div>` });
  }
  const pages = {
    '/disclosure': ['Affiliate disclosure', `<p>Kuriofind is a product-discovery publisher. Many links on this site and in our social videos are <strong>affiliate links</strong>: if you click one and make a purchase, we may earn a commission from the merchant or affiliate network, at no extra cost to you.</p><p>${esc(AMAZON_STATEMENT)}</p><p>Commissions never change the price you pay. Our product videos and images use <strong>AI-generated visuals</strong> and are labeled as such on each platform. We describe products using the merchant's published information; we do not publish fake reviews or testimonials, and we do not claim to have personally tested a product unless we say so explicitly.</p><p>Programs we may participate in include Amazon Associates, Awin, impact.com, CJ Affiliate and direct merchant programs.</p>`],
    '/privacy': ['Privacy policy', `<p>Last updated: ${new Date().toISOString().slice(0, 10)}</p><h3>What we collect</h3><p>When you click a "Check price" link we record the click to measure which content is useful: time, the link, the referring page or platform, your browser's user-agent, and a one-way hash of your IP address that changes daily (we do not store your IP address). We do not use advertising cookies and we do not sell personal data.</p><h3>Third parties</h3><p>When you leave to a merchant (for example Amazon), that merchant and the affiliate network may set their own cookies to attribute your purchase. Their privacy policies apply.</p><h3>Your rights</h3><p>You may contact us to ask about or delete data related to you, under applicable law including the Israeli Privacy Protection Law and, where relevant, the GDPR.</p><h3>Controller</h3><p>${esc(biz.legal_name || 'Kuriofind')}${biz.country ? ', ' + esc(biz.country) : ''}. Contact: ${biz.contact_email ? `<a href="mailto:${esc(biz.contact_email)}">${esc(biz.contact_email)}</a>` : 'see the Contact page'}.</p>`],
    '/cookies': ['Cookie policy', `<p>This site itself does not set advertising or analytics cookies for visitors. A strictly necessary session cookie is used only in the private admin area. Merchants and affiliate networks you visit after clicking a link may set cookies to track referrals; see their policies.</p>`],
    '/terms': ['Terms of use', `<p>Content on Kuriofind is for general information. Prices, availability and specifications are provided by merchants and may change. Always check details on the merchant's site before purchasing. Purchases are made with the merchant, not with Kuriofind.</p>`],
    '/contact': ['Contact', biz.contact_email ? `<p>Business and partnership enquiries: <a href="mailto:${esc(biz.contact_email)}">${esc(biz.contact_email)}</a></p>` : '<p>Contact details coming soon.</p>'],
  };
  if (pages[path]) return layout({ path, title: pages[path][0], body: `<div class="prose"><h1>${pages[path][0]}</h1>${pages[path][1]}</div>` });
  return null;
}

export async function sitemap() {
  const ps = await publicProducts();
  const urls = ['/', '/trending', '/collections', '/disclosure', '/privacy', '/cookies', '/contact', ...Object.keys(CATS).map(c => `/collections/${c}`), ...ps.map(p => `/p/${p.slug}`)];
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${publicBaseUrl()}${u}</loc></url>`).join('')}</urlset>`;
}

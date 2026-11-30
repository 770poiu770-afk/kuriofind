// Kuriofind control center — vanilla JS SPA, Hebrew RTL by default with optional English LTR.
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let LANG = localStorage.getItem('kf_lang') || 'he';

const T = {
  he: { overview: 'סקירה', command: 'מרכז פיקוד AI', opportunities: 'הזדמנויות', finder: 'מאתר מוצרים ויראליים', products: 'מאגר מוצרים', networks: 'רשתות שותפים', links: 'קישורי אפיליאייט', studio: 'סטודיו קריאייטיב AI', videos: 'ספריית וידאו', images: 'ספריית תמונות', social: 'חשבונות רשתות', calendar: 'לוח פרסומים', campaigns: 'מנהל קמפיינים', analytics: 'אנליטיקה', earnings: 'הכנסות', payouts: 'תשלומים', rules: 'כללי אוטומציה', agents: 'פעילות סוכנים', settings: 'הגדרות', security: 'אבטחה', stop: 'עצירת חירום', resume: 'הפעל מחדש', stopped: 'עצירת חירום פעילה — שום פרסום או סוכן לא רץ.', logout: 'התנתק', save: 'שמור', cancel: 'ביטול', loading: 'טוען…' },
  en: { overview: 'Overview', command: 'AI Command Center', opportunities: 'Opportunities', finder: 'Viral Product Finder', products: 'Product Database', networks: 'Affiliate Networks', links: 'Affiliate Links', studio: 'AI Creative Studio', videos: 'Video Library', images: 'Image Library', social: 'Social Accounts', calendar: 'Publishing Calendar', campaigns: 'Campaign Manager', analytics: 'Analytics', earnings: 'Earnings', payouts: 'Payouts', rules: 'Automation Rules', agents: 'Agent Activity', settings: 'Settings', security: 'Security', stop: 'Emergency STOP', resume: 'Resume', stopped: 'Emergency stop active — no publishing or agents are running.', logout: 'Log out', save: 'Save', cancel: 'Cancel', loading: 'Loading…' },
};
const t = k => T[LANG][k] || T.he[k] || k;
const ICONS = { overview: '◎', command: '✦', opportunities: '◆', finder: '⌕', products: '▤', networks: '⛓', links: '🔗', studio: '🎬', videos: '▶', images: '🖼', social: '◉', calendar: '🗓', campaigns: '🚀', analytics: '📈', earnings: '₪', payouts: '💳', rules: '⚙', agents: '🤖', settings: '☰', security: '🛡' };
const SECTIONS = Object.keys(ICONS);
const ST = { verified: 'עובד ומאומת', connected_untested: 'מחובר, לא נבדק', awaiting_approval: 'ממתין לאישור חיצוני', requires_action: 'דורש פעולה שלך', unavailable: 'לא זמין', candidate: 'מועמד', qualified: 'מוכשר', approved: 'מאושר', promoting: 'בקידום', paused: 'מושהה', rejected: 'נדחה', unavailable_p: 'לא זמין', unverified: 'לא מאומת', invalid: 'לא תקין', scheduled: 'מתוזמן', needs_confirmation: 'ממתין לאישורך', publishing: 'מתפרסם', published: 'פורסם', published_private: 'פורסם כפרטי', failed: 'נכשל', cancelled: 'בוטל', manual_pending: 'להעלאה ידנית', pending: 'ממתין', paid: 'שולם', passed: 'עבר QA', blocked: 'נחסם ב-QA', not_connected: 'לא מחובר', connected: 'מחובר', token_expired: 'פג תוקף', error: 'שגיאה', not_applied: 'לא נרשם', applied: 'נשלחה בקשה', pending_approval: 'ממתין לאישור', active_under_review: 'פעיל — בבדיקה סופית', suspended: 'מושעה', draft: 'טיוטה', awaiting: 'ממתין לאישור', running: 'רץ', 'n/a': '—' };
const badge = s => `<span class="b ${esc(s)}">${esc(LANG === 'he' ? (ST[s] || s) : s)}</span>`;
const fmt = (n, d = 0) => n == null ? '—' : Number(n).toLocaleString(LANG === 'he' ? 'he-IL' : 'en-US', { maximumFractionDigits: d });
const date = d => d ? new Date(d).toLocaleString(LANG === 'he' ? 'he-IL' : 'en-US', { dateStyle: 'short', timeStyle: 'short' }) : '—';

async function api(path, opts = {}) {
  const r = await fetch('/api' + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers: opts.body && !(opts.body instanceof FormData) ? { 'content-type': 'application/json' } : {}, body: opts.body instanceof FormData ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined, credentials: 'same-origin' });
  if (r.status === 401) { renderLogin(); throw new Error('unauthorized'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || 'HTTP ' + r.status);
  return d;
}
function toast(msg, err) { const el = document.createElement('div'); el.className = 'toast' + (err ? ' err' : ''); el.textContent = msg; document.body.append(el); setTimeout(() => el.remove(), err ? 7000 : 3500); }
async function act(btn, fn, okMsg) {
  const old = btn?.innerHTML; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
  try { const r = await fn(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); return r; } catch (e) { if (e.message !== 'unauthorized') toast(e.message, true); } finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}
function modal(html, onMount) {
  const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg) bg.remove(); }); document.body.append(bg);
  bg.close = () => bg.remove(); onMount?.(bg); return bg;
}
window.__kf = {};

// ---------- Charts (SVG) ----------
function lineChart(points, { h = 160, color = '#7B61FF' } = {}) {
  if (!points.length) return '<div class="muted small">אין עדיין נתונים אמיתיים להצגה.</div>';
  const w = 600, max = Math.max(1, ...points.map(p => p.v)), step = w / Math.max(1, points.length - 1);
  const xy = points.map((p, i) => [i * step, h - 20 - (p.v / max) * (h - 40)]);
  const d = xy.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" style="direction:ltr"><defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L${w},${h - 20} L0,${h - 20} Z" fill="url(#lg)"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
    ${xy.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="${color}"><title>${points[i].l}: ${points[i].v}</title></circle>`).join('')}
    <text x="0" y="${h - 4}" fill="#8A93AD" font-size="11">${esc(points[0].l)}</text><text x="${w}" y="${h - 4}" fill="#8A93AD" font-size="11" text-anchor="end">${esc(points.at(-1).l)}</text></svg>`;
}
function barList(rows) { const max = Math.max(1, ...rows.map(r => r.v)); return rows.map(r => `<div style="margin:8px 0"><div class="row" style="justify-content:space-between"><span>${esc(r.l)}</span><b>${fmt(r.v, 2)}</b></div><div class="bar"><i style="width:${(r.v / max) * 100}%"></i></div></div>`).join('') || '<div class="muted small">אין נתונים.</div>'; }

// ---------- Shell ----------
let current = 'overview', stopState = false;
async function boot() {
  document.documentElement.lang = LANG; document.documentElement.dir = LANG === 'he' ? 'rtl' : 'ltr';
  try { await api('/me'); } catch { return; }
  renderShell(); route();
}
function renderShell() {
  $('#root').innerHTML = `<div class="shell"><aside id="side"><div class="brand"><img src="/brand/favicon-64.png" alt=""><span>kurio<b>find</b></span></div>
    <nav class="nav">${SECTIONS.map(s => `<a href="#${s}" data-s="${s}"><span class="ic">${ICONS[s]}</span>${t(s)}</a>`).join('')}</nav>
    <div style="padding:14px 10px" class="row"><button class="btn ghost sm" id="langBtn">${LANG === 'he' ? 'English' : 'עברית'}</button><button class="btn ghost sm" id="outBtn">${t('logout')}</button></div></aside>
    <main><div id="stopbar"></div><div class="top"><button class="btn ghost sm menu-btn" id="menuBtn">☰</button><h1 id="title"></h1><div class="sp"></div><button class="btn red" id="stopBtn">⛔ ${t('stop')}</button></div><div id="view"></div></main></div>`;
  $('#langBtn').onclick = () => { LANG = LANG === 'he' ? 'en' : 'he'; localStorage.setItem('kf_lang', LANG); boot(); };
  $('#outBtn').onclick = async () => { await fetch('/api/logout', { method: 'POST' }); location.reload(); };
  $('#menuBtn').onclick = () => $('#side').classList.toggle('open');
  $('#stopBtn').onclick = e => act(e.currentTarget, async () => { await api(stopState ? '/resume' : '/stop', { body: {} }); await refreshStop(); });
  refreshStop();
}
async function refreshStop() {
  const s = await api('/settings').catch(() => ({})); stopState = s.emergency_stop === true;
  $('#stopbar').innerHTML = stopState ? `<div class="stopbar">⛔ <b>${t('stopped')}</b></div>` : '';
  $('#stopBtn').innerHTML = stopState ? '▶ ' + t('resume') : '⛔ ' + t('stop'); $('#stopBtn').className = 'btn ' + (stopState ? 'mint' : 'red');
}
window.addEventListener('hashchange', route);
function route() {
  const [s, qs] = (location.hash.slice(1) || 'overview').split('?');
  current = SECTIONS.includes(s) ? s : 'overview';
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.s === current));
  $('#side')?.classList.remove('open');
  $('#title').textContent = t(current);
  $('#view').innerHTML = `<div class="muted">${t('loading')}</div>`;
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  if (params.error) toast(params.error, true); if (params.connected) toast('החשבון חובר: ' + params.connected);
  Promise.resolve(VIEWS[current](params)).catch(e => { if (e.message !== 'unauthorized') $('#view').innerHTML = `<div class="card">שגיאה: ${esc(e.message)}</div>`; });
}

// ---------- Login / setup ----------
async function renderLogin() {
  const s = await fetch('/api/session').then(r => r.json());
  document.documentElement.dir = 'rtl';
  $('#root').innerHTML = `<div class="card login"><div class="brand"><img src="/brand/favicon-64.png" alt=""><span>kurio<b>find</b></span></div>
    <p class="muted" style="text-align:center">${s.needsSetup ? 'הגדרה ראשונית: צור את משתמש המנהל שלך.' : 'התחבר למרכז השליטה'}</p>
    <form id="lf"><label>אימייל</label><input name="email" type="email" required autocomplete="username"><label>סיסמה ${s.needsSetup ? '(לפחות 12 תווים)' : ''}</label><input name="password" type="password" required autocomplete="${s.needsSetup ? 'new-password' : 'current-password'}">
    <div style="margin-top:16px"><button class="btn" style="width:100%">${s.needsSetup ? 'צור משתמש והתחבר' : 'התחבר'}</button></div></form></div>`;
  $('#lf').onsubmit = async e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); try { await fetch(s.needsSetup ? '/api/setup' : '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(f) }).then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); }); boot(); } catch (er) { toast(er.message, true); } };
}

// ---------- Views ----------
const V = $ => $; // marker
const VIEWS = {
  async overview() {
    const o = await api('/overview');
    const e = Object.fromEntries(['pending', 'approved', 'rejected', 'paid'].map(s => [s, o.earnings.allTime.filter(r => r.status === s).reduce((a, r) => a + +r.total, 0)]));
    $('#view').innerHTML = `<div class="grid g4">
      ${[['מוצרים פעילים', o.products.active, `${o.products.total} במאגר · ${o.products.types} סוגי מוצר ממגמות`], ['קישורים מאומתים', o.links.verified, `מתוך ${o.links.total}`], ['סרטונים / תמונות', `${o.creatives.videos} / ${o.creatives.images}`, 'קריאייטיבים מוכנים'], ['פוסטים שפורסמו', o.posts.published, `${o.posts.queued} בתור · ${o.posts.failed} נכשלו`], ['קליקים אמיתיים (7 ימים)', o.clicks7, 'ללא בוטים'], ['עמלות מאושרות', '$' + fmt(e.approved + e.paid, 2), `ממתין: $${fmt(e.pending, 2)} · נדחה: $${fmt(e.rejected, 2)}`]].map(([l, v, s]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">${v}</div><div class="muted small">${s}</div></div>`).join('')}
    </div>
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><h3>קליקים אמיתיים על קישורים — 30 יום</h3>${lineChart(o.clicksSeries.map(r => ({ l: new Date(r.d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }), v: r.human })))}</div>
      <div class="card"><h3>עמלות לפי סטטוס (מדווח ע"י הרשתות)</h3>${barList([['ממתין', e.pending], ['מאושר', e.approved], ['שולם', e.paid], ['נדחה', e.rejected]].map(([l, v]) => ({ l, v })))}<div class="muted small">${esc(o.earnings.note)}</div></div>
      <div class="card"><h3>מוצרים מובילים לפי ציון ויראליות</h3><table>${o.topProducts.map(p => `<tr><td>${esc(p.name)}</td><td>${badge(p.status)}</td><td class="score">${p.viral_score ?? '—'}</td><td class="muted small">ביטחון ${p.score_confidence ?? '—'}%</td></tr>`).join('') || '<tr><td class="muted">הרץ גילוי במאתר המוצרים</td></tr>'}</table></div>
      <div class="card"><h3>התראות</h3>${o.notifications.map(n => `<div style="margin-bottom:10px">${badge(n.level === 'error' ? 'error' : n.level === 'warn' ? 'pending' : 'verified')} <b>${esc(n.title)}</b><div class="muted small">${esc(n.body)} · ${date(n.created_at)}</div></div>`).join('') || '<div class="muted">אין התראות חדשות.</div>'}${o.notifications.length ? '<button class="btn ghost sm" id="rd">סמן כנקרא</button>' : ''}</div>
    </div>`;
    $('#rd') && ($('#rd').onclick = e => act(e.target, () => api('/notifications/read', { body: {} })).then(route));
  },

  async command() {
    const ex = ['מצא 20 מוצרים ויראליים חדשים', 'צור פרסומות ל-5 המוצרים הטובים ביותר', 'פרסם את הקמפיינים המאושרים של היום', 'מצא מוצרים עם עמלה מעל 10%', 'עצור קידום של מוצרים שלא מצליחים', 'כמה הרווחתי השבוע?', 'צור קמפיין חדש למוצר #1', 'נתח אילו סרטונים מביאים הכי הרבה קליקים', 'מצא מוצרים טרנדיים בארה"ב', 'סטטוס אינטגרציות'];
    $('#view').innerHTML = `<div class="card"><div class="chat" id="chat"><div class="msg a">שלום! אני המנהל הראשי של Kuriofind. תן לי פקודה בעברית ואני אפעיל את הסוכנים המתאימים. כל פעולה נרשמת ביומן הפעילות.</div></div>
      <form id="cf" class="row" style="margin-top:12px"><input class="grow" name="t" placeholder="כתוב פקודה…" autocomplete="off"><button class="btn">שלח</button></form>
      <div class="chips" style="margin-top:12px">${ex.map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div></div>`;
    const send = async text => {
      const chat = $('#chat'); chat.insertAdjacentHTML('beforeend', `<div class="msg u">${esc(text)}</div><div class="msg a" id="pending"><span class="spin"></span> עובד על זה…</div>`); chat.scrollTop = 1e9;
      try {
        const r = await api('/command', { body: { text } });
        const tbl = r.table?.length ? `<div class="tw"><table><tr>${Object.keys(r.table[0]).map(k => `<th>${esc(k)}</th>`).join('')}</tr>${r.table.map(row => `<tr>${Object.values(row).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</table></div>` : '';
        $('#pending').outerHTML = `<div class="msg a">${esc(r.reply)}${tbl}${r.list ? '<ul>' + r.list.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>' : ''}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ''}</div>`;
      } catch (e) { $('#pending').outerHTML = `<div class="msg a">שגיאה: ${esc(e.message)}</div>`; }
      chat.scrollTop = 1e9; refreshStop();
    };
    $('#cf').onsubmit = e => { e.preventDefault(); const v = e.target.t.value.trim(); if (v) { e.target.t.value = ''; send(v); } };
    document.querySelectorAll('.chip').forEach(c => c.onclick = () => send(c.textContent));
  },

  async finder() {
    const ps = (await api('/products')).filter(p => p.specs?.is_product_type || p.source === 'discovery');
    $('#view').innerHTML = `<div class="card"><div class="row"><select id="cat" style="width:auto"><option value="">כל הקטגוריות</option>${['gadgets', 'smart_home', 'kitchen', 'beauty', 'travel', 'accessories', 'everyday'].map(c => `<option>${c}</option>`).join('')}</select><input id="lim" type="number" value="20" style="width:90px"><button class="btn coral" id="run">⌕ הרץ סריקת מגמות</button>
      <span class="muted small grow">מקורות: Wikipedia Pageviews API, Hacker News API, YouTube Data API ו-Reddit (אם הוגדרו מפתחות). אין scraping. צפיות ומעורבות ≠ רכישות.</span></div>
      <div class="row" style="margin-top:10px"><input id="term" class="grow" placeholder="בדיקת מונח ספציפי (באנגלית), למשל: smart ring"><button class="btn ghost" id="probe">בדוק אותות</button></div><div id="probeOut"></div></div>
      <div class="grid g3" style="margin-top:16px">${ps.map(p => scoreCard(p)).join('') || '<div class="muted">עוד לא הורצה סריקה.</div>'}</div>`;
    $('#run').onclick = e => act(e.target, () => api('/discover', { body: { category: $('#cat').value || undefined, limit: +$('#lim').value } }), r => `נסרקו ${r.scanned}, נוספו ${r.added}`).then(route);
    $('#probe').onclick = e => act(e.target, async () => { const r = await api('/signals/preview', { body: { term: $('#term').value } }); $('#probeOut').innerHTML = `<div style="margin-top:12px">${scoreCard({ name: $('#term').value, viral_score: r.score, score_confidence: r.confidence, score_breakdown: { ...r, signals: r.signals } })}</div>`; });
    bindLinkToListing();
  },

  async products(params) {
    const ps = (await api('/products')).filter(p => !p.specs?.is_product_type);
    $('#view').innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn coral" id="add">+ הוסף מוצר אמיתי</button><span class="muted small">מוצר = רישום ספציפי אצל מוכר, עם מחיר, עמלה ותוכנית שותפים. הנתונים מוזנים ממך/מפיד רשמי — לא מומצאים.</span></div>
      <div class="card tw"><table><tr><th>מוצר</th><th>מוכר</th><th>מחיר</th><th>עמלה</th><th>רשת</th><th>ציון</th><th>קישור</th><th>סרטונים</th><th>סטטוס</th><th></th></tr>
      ${ps.map(p => `<tr><td><b>${esc(p.name)}</b><div class="muted small">${esc(p.category || '')}</div></td><td>${esc(p.merchant || '—')}</td><td>${p.price != null ? '$' + fmt(p.price, 2) : '—'}</td><td>${p.commission_rate != null ? p.commission_rate + '%' : p.commission_amount != null ? '$' + p.commission_amount : '—'}</td><td>${esc(p.network_name || '—')} ${p.network_status ? badge(p.network_status) : ''}</td><td class="score">${p.viral_score ?? '—'}</td><td>${p.verified_links ? badge('verified') : badge('requires_action')}</td><td>${p.videos}</td><td>${badge(p.status)}</td><td><button class="btn ghost sm" data-open="${p.id}">פתח</button></td></tr>`).join('') || '<tr><td colspan="10" class="muted">אין מוצרים עדיין.</td></tr>'}</table></div>`;
    $('#add').onclick = () => productForm({});
    document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => productDetail(+b.dataset.open));
    if (params.open) productDetail(+params.open);
  },

  async networks() {
    const cat = await api('/catalog');
    const LV = { official: ['verified', 'רשמי'], third_party: ['pending', 'מקור צד ג\''], unverified: ['requires_action', 'לא אומת'] };
    const lv = l => `<span class="b ${LV[l][0]}">${LV[l][1]}</span>`;
    const src = u => u ? ` <a href="${esc(u)}" target="_blank" rel="noopener" class="small">מקור</a>` : '';
    const kit = await api('/kit');
    $('#view').innerHTML = `<div class="card"><h3>טיוטות בקשה — AliExpress Portals ו-Awin</h3><div class="small" style="color:var(--amber);margin-bottom:8px">טיוטה לבדיקתך בלבד. שום דבר לא נשלח אוטומטית. שדות "[ימולא על ידך]" — רק מידע אמיתי.${kit.missing.length ? ' חסר: ' + kit.missing.map(esc).join(' · ') : ''}</div>
      <div class="grid g2">${Object.values(kit.applications).map(a => `<div class="card"><div class="row"><b class="grow">${esc(a.network)}</b>${badge('draft')}<a class="btn ghost sm" href="${esc(a.url)}" target="_blank" rel="noopener">טופס רשמי ↗</a></div><table class="small">${a.fields.map(([f, v]) => `<tr><th style="width:30%">${esc(f)}</th><td>${esc(v)} ${v.startsWith('[') ? '' : `<button class="btn ghost sm" data-copy="${esc(v)}">העתק</button>`}</td></tr>`).join('')}</table></div>`).join('')}</div>
      <h3 style="margin-top:14px">אתר במקום רשתות חברתיות?</h3><table class="small"><tr><th>רשת</th><th>אתר</th><th>רשתות חברתיות</th></tr>${kit.research.map(r => `<tr><td>${esc(r.network)}</td><td>${esc(r.website)}</td><td>${esc(r.social)} <a href="${esc(r.source)}" target="_blank" rel="noopener">מקור</a></td></tr>`).join('')}</table></div>
      <div class="card" style="margin-top:14px"><h3>סדר הרשמה מומלץ</h3><div class="muted small" style="margin-bottom:8px">מחושב לפי: זכאות מישראל (רמת אימות), התאמה לגאדג'טים ולוידאו קצר, קלות אישור, ויצירת קישורים אוטומטית. זו הערכה, לא הבטחת קבלה.</div>
      <table>${cat.plan.map((p, i) => `<tr><td><b>${i + 1}. ${esc(p.name)}</b></td><td class="score">${p.score}</td><td class="small muted">${esc(p.why[0])}</td><td>${badge((cat.networks.find(n => n.id === p.id)?.account?.status) || 'not_applied')}</td></tr>`).join('')}</table>
      <div class="small muted" style="margin-top:8px">רשתות נוספות לבדיקה בהמשך: ${cat.to_investigate.map(esc).join(' · ')}</div></div>
      <div class="card small" style="margin:14px 0">המערכת תומכת בכל הרשתות במקביל: לכל מוצר קישורים מכמה רשתות, כל קישור נבדק מול החשבון שלו, ורשת נחשבת "פעילה" רק עם מזהה אמיתי ותיעוד אישור.</div>
      <div class="grid g2">${cat.networks.map(n => { const a = n.account || {}; return `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${esc(n.name)}</h3>${badge(a.status || 'not_applied')}</div>
        <div class="small muted" style="margin:6px 0">${esc(n.fit.note)}</div>
        <table class="small"><tr><th>ישראל</th><td>${lv(n.israel.level)} ${esc(n.israel.note)}</td></tr>
        <tr><th>דרישות</th><td>${lv(n.requirements.level)} ${esc(n.requirements.text)}${src(n.requirements.source)}</td></tr>
        <tr><th>תשלום</th><td>${lv(n.payment.level)} ${n.payment.methods.map(esc).join(' · ')}<br>סף: ${esc(n.payment.threshold)} · ${esc(n.payment.schedule)}${n.payment.fee ? ' · ' + esc(n.payment.fee) : ''}${src(n.payment.source)}</td></tr>
        <tr><th>עמלות</th><td>${lv(n.commission.level)} ${esc(n.commission.text)}${src(n.commission.source)}</td></tr>
        <tr><th>עוגייה</th><td>${lv(n.cookie.level)} ${esc(n.cookie.text)}</td></tr>
        <tr><th>API קישורים</th><td>${{ official_api: '✅ API רשמי', documented_format: 'פורמט מתועד', gated_api: '🔒 API אחרי סף מכירות', dashboard_only: 'ידני מהדשבורד' }[n.api.link_generation] || n.api.link_generation}${n.api.adapter ? ' · <b>מחובר במערכת</b>' : ''} <span class="muted">${esc(n.api.note)}</span></td></tr></table>
        ${n.signup_url ? `<div style="margin:8px 0"><a class="btn ghost sm" href="${esc(n.signup_url)}" target="_blank" rel="noopener">אתר ההרשמה הרשמי ↗</a>${n.api.adapter ? ` <button class="btn ghost sm" data-test="${n.id}">בדוק חיבור API</button>` : ''}</div>` : ''}
        ${a.applied_at ? `<div class="small muted">נשלחה בקשה: ${date(a.applied_at)}</div>` : ''}${a.activated_at ? `<div class="small muted">הופעל: ${date(a.activated_at)} · ${esc(a.evidence || '')}</div>` : ''}
        <details><summary class="small">עדכון סטטוס החשבון שלי</summary><form data-net="${n.id}"><label>סטטוס</label><select name="status">${['not_applied', 'applied', 'pending_approval', 'active_under_review', 'approved', 'rejected', 'suspended'].map(s => `<option value="${s}" ${a.status === s ? 'selected' : ''}>${ST[s] || s}</option>`).join('')}</select>
        <div class="row"><div class="grow"><label>Tracking ID</label><input name="tracking_tag" dir="ltr" value="${esc(a.tracking_tag || '')}"></div><div class="grow"><label>Publisher / Campaign ID</label><input name="publisher_id" dir="ltr" value="${esc(a.publisher_id || '')}"></div></div>
        <label>איך אומת (חובה כשמסמנים "פעיל")</label><input name="evidence" placeholder="למשל: מייל אישור מתאריך…"><label>הערות</label><input name="notes" value="${esc(a.notes || '')}"><div style="margin-top:10px"><button class="btn sm">${t('save')}</button></div></form></details></div>`; }).join('')}</div>`;
    document.querySelectorAll('[data-net]').forEach(f => f.onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(f)); if (!d.evidence) delete d.evidence; act(e.submitter, () => api('/networks/' + f.dataset.net, { method: 'PATCH', body: d }), 'נשמר').then(r => r && route()); });
    document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('הועתק'); });
    document.querySelectorAll('[data-test]').forEach(b => b.onclick = () => act(b, () => api(`/adapters/${b.dataset.test}/test`, { body: {} }), r => r.ok ? 'חיבור API תקין ✓' : r.ok === null ? r.note : 'נכשל: ' + r.error));
  },

  async opportunities() {
    const rows = await api('/opportunities');
    const COMPO = { expected_commission: 'עמלה צפויה', demand: 'ביקוש', conversion: 'המרה', merchant: 'מוניטין', shipping: 'משלוח', audience: 'קהל/מדינות', tracking: 'מעקב' };
    $('#view').innerHTML = `<div class="card"><h3>ייבוא מוצר בקליק</h3><form id="imf" class="row"><input name="url" class="grow" dir="ltr" placeholder="https://www.aliexpress.com/item/… · https://www.ebay.com/itm/… · כל קישור מוצר"><select name="category" style="width:auto">${['gadgets', 'smart_home', 'kitchen', 'beauty', 'travel', 'accessories', 'everyday', 'lifestyle', 'home_improvement'].map(c => `<option>${c}</option>`).join('')}</select><button class="btn coral">ייבא</button></form>
      <details class="small"><summary>ב-Awin / impact.com</summary><div class="row"><input form="imf" name="network_id" placeholder="awin / impact" style="width:140px"><input form="imf" name="advertiserId" placeholder="Awin Advertiser ID"><input form="imf" name="programId" placeholder="impact Program ID"></div></details>
      <div class="muted small" style="margin-top:6px">המערכת שולפת נתוני מוצר רשמיים מה-API של הרשת (מחיר, עמלה, דירוג מוכר, משלוח, תמונות), מייצרת את קישור השותפים שלך דרך ה-API, בודקת אותו, ושומרת. אם רשת לא מאפשרת — תקבל הוראה מה להזין ידנית.</div><div id="imo"></div></div>
      <div class="grid g2" style="margin-top:16px">${rows.map(r => `<div class="card"><div class="row"><b class="grow">${esc(r.name)}</b><span class="score">${r.score ?? '—'}</span></div>
        <div class="muted small">${esc(r.network || 'ללא רשת')} ${r.network_status ? badge(r.network_status) : ''} · כיסוי נתונים ${r.confidence}%${r.expected_commission_per_sale != null ? ` · <b>$${r.expected_commission_per_sale.toFixed(2)}</b> למכירה` : ''}</div>
        ${Object.entries(r.components).map(([k, v]) => `<div class="row small" style="margin-top:6px"><span style="width:90px">${COMPO[k]}</span><div class="bar grow"><i style="width:${v}%"></i></div><b style="width:30px">${Math.round(v)}</b></div>`).join('')}
        <ul class="small" style="margin:8px 0;padding-inline-start:18px">${r.why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>${r.missing.length ? `<div class="small" style="color:var(--amber)">חסר: ${r.missing.map(esc).join(', ')}</div>` : ''}
        <a class="btn ghost sm" href="#products?open=${r.id}">פתח מוצר</a></div>`).join('') || '<div class="muted">אין עדיין מוצרים ספציפיים. ייבא מוצר מקישור.</div>'}</div>`;
    $('#imf').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); for (const k of ['network_id', 'advertiserId', 'programId']) if (!d[k]) delete d[k];
      act(e.submitter, async () => { const r = await api('/import', { body: d }); $('#imo').innerHTML = `<ul class="steps">${r.steps.map(s => `<li>${s.ok ? '✅' : '❌'} ${esc({ product_data: 'נתוני מוצר מה-API', stored: 'נשמר במאגר', link_generated: 'יצירת קישור שותפים', link_verified: 'אימות קישור', opportunity_scored: 'ציון הזדמנות' }[s.step] || s.step)}${s.status ? ' — ' + esc(ST[s.status] || s.status) : ''}${s.error ? ' — ' + esc(s.error) : ''}${(s.problems || []).length ? ' — ' + s.problems.map(esc).join('; ') : ''}${s.needs_setup ? ' <a href="#security">הגדר →</a>' : ''}</li>`).join('')}</ul><a class="btn sm" href="#products?open=${r.productId}">פתח את המוצר</a>`; return r; }); };
  },

  async links() {
    const [ls, ps, ns] = await Promise.all([api('/links'), api('/products'), api('/networks')]);
    $('#view').innerHTML = `<div class="card"><h3>הוספת קישור אפיליאייט מהחשבון שלך</h3><form id="lf" class="row"><select name="product_id" class="grow">${ps.filter(p => !p.specs?.is_product_type).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><select name="network_id" style="width:auto">${ns.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('')}</select><input name="affiliate_url" class="grow" placeholder="https://amzn.to/… או https://www.amazon.com/dp/…?tag=…" dir="ltr"><button class="btn">הוסף ובדוק</button></form>
      <div class="muted small" style="margin-top:8px">המערכת לא מוסיפה ולא ממציאה פרמטרי מעקב. הדבק בדיוק את הקישור שקיבלת מהתוכנית (Amazon SiteStripe / Awin Link Builder / Impact וכו').</div></div>
      <div class="card tw" style="margin-top:16px"><table><tr><th>#</th><th>מוצר</th><th>רשת</th><th>קישור</th><th>קישור מעקב שלנו</th><th>סטטוס</th><th>קליקים</th><th>בדיקה אחרונה</th><th></th></tr>
      ${ls.map(l => `<tr><td>${l.id}</td><td>${esc(l.product_name)}</td><td>${esc(l.network_id)}</td><td class="small" dir="ltr" style="max-width:260px;word-break:break-all">${esc(l.affiliate_url)}</td><td><span class="code">/go/${esc(l.slug)}</span></td><td>${badge(l.status)}${(l.last_check?.problems || l.last_check?.structural?.problems || []).map(p => `<div class="small" style="color:var(--coral)">${esc(p)}</div>`).join('')}${l.last_check?.live?.botBlocked ? '<div class="small muted">המוכר חוסם בדיקות אוטומטיות — נדרשת בדיקת קליק ידנית</div>' : ''}${l.last_check?.method === 'user_manual_click_test' ? '<div class="small muted">אומת ידנית</div>' : ''}</td><td>${l.clicks}</td><td class="small">${date(l.last_checked)}</td>
      <td><button class="btn ghost sm" data-chk="${l.id}">בדוק</button> ${l.status === 'unverified' ? `<button class="btn ghost sm" data-man="${l.id}" data-url="${esc(l.affiliate_url)}">אימות ידני</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">אין קישורים.</td></tr>'}</table></div>`;
    $('#lf').onsubmit = e => { e.preventDefault(); act(e.submitter, async () => { const l = await api('/links', { body: Object.fromEntries(new FormData(e.target)) }); return api(`/links/${l.id}/check`, { body: {} }); }, r => 'תוצאה: ' + (ST[r.status] || r.status)).then(route); };
    document.querySelectorAll('[data-chk]').forEach(b => b.onclick = () => act(b, () => api(`/links/${b.dataset.chk}/check`, { body: {} }), r => 'תוצאה: ' + (ST[r.status] || r.status)).then(route));
    document.querySelectorAll('[data-man]').forEach(b => b.onclick = () => modal(`<h3>אימות קישור ידני</h3><ol class="steps"><li>פתח את הקישור בדפדפן: <a href="${b.dataset.url}" target="_blank" rel="noopener" dir="ltr">${esc(b.dataset.url)}</a></li><li>ודא שהגעת לעמוד המוצר הנכון אצל המוכר.</li><li>באמזון: בדוק שבשורת הכתובת מופיע <span class="code">tag=</span> עם ה-Tracking ID שלך, או שבפס SiteStripe העליון כתוב שהקישור שלך.</li></ol><label>מה ראית? (נשמר ביומן)</label><input id="mn" placeholder="הגעתי לעמוד המוצר, tag=… מופיע"><div class="row" style="margin-top:14px"><button class="btn" id="ok">אני מאשר שבדקתי</button><button class="btn ghost" id="cx">${t('cancel')}</button></div>`, m => { $('#cx', m).onclick = m.close; $('#ok', m).onclick = e => act(e.target, () => api(`/links/${b.dataset.man}/confirm`, { body: { note: $('#mn', m).value } }), 'הקישור אומת').then(() => { m.close(); route(); }); }));
  },

  async studio() {
    const ps = (await api('/products')).filter(p => !p.specs?.is_product_type);
    $('#view').innerHTML = `<div class="card"><h3>יצירת פרסומות למוצר</h3><div class="row"><select id="sp" class="grow">${ps.map(p => `<option value="${p.id}">${esc(p.name)} ${p.verified_links ? '✓' : '(אין קישור מאומת)'}</option>`).join('')}</select>
      <select id="sl" style="width:auto"><option value="en">אנגלית (קהל בינלאומי)</option><option value="he">עברית</option></select><select id="sn" style="width:auto"><option>1</option><option>2</option><option selected>3</option></select><button class="btn coral" id="go">🎬 צור פרסומות</button></div>
      <div class="muted small" style="margin-top:10px">לכל קונספט: וידאו אנכי 1080×1920 עם תנועה ומעברים, מוזיקה מקורית, (קריינות AI אם הוגדר מפתח OpenAI), + 4 תמונות (סטורי, פיד, פיצ'ר, תמונה ממוזערת) + כיתובים לכל פלטפורמה עם גילוי נאות. הסגנון נבחר לפי המוצר: יוקרה קולנועית / טכנולוגי / הדגמה מעשית / לייפסטייל. הקופי משתמש רק בעובדות שהוזנו למוצר. תמונות מוצר משולבות רק אם סומנו כבעלות זכויות שימוש.</div><div id="so"></div></div>`;
    $('#go').onclick = e => act(e.target, () => api(`/products/${$('#sp').value}/ads`, { body: { lang: $('#sl').value, concepts: +$('#sn').value } }), r => `נוצרו ${r.concepts} קונספטים`).then(r => { if (r) location.hash = 'videos'; });
  },

  async videos() {
    const cs = await api('/creatives?kind=video');
    $('#view').innerHTML = `<div class="media">${cs.map(c => `<div class="card"><video src="${esc(c.file_path)}" poster="${esc(c.thumb_path || '')}" controls playsinline preload="none"></video>
      <div style="margin-top:8px"><b>${esc(c.product_name)}</b> · ${esc(c.platform)}</div><div class="muted small">${esc(c.concept || '')} · ${esc(c.style)} · ${fmt(c.duration_sec, 1)}ש' · ${c.lang}</div>
      <div style="margin:6px 0">${badge(c.qa_status)} ${c.approved_by_user ? badge('approved') : ''}</div>${(c.qa_report?.issues || []).map(i => `<div class="small" style="color:${i.severity === 'block' ? 'var(--red)' : 'var(--amber)'}">${esc(i.msg)}</div>`).join('')}
      <details class="small"><summary>כיתוב</summary><pre style="white-space:pre-wrap">${esc(c.caption)}</pre></details>
      <div class="row" style="margin-top:8px"><a class="btn ghost sm" href="${esc(c.file_path)}" download>הורד</a><button class="btn ghost sm" data-qa="${c.id}">QA מחדש</button>${c.qa_status === 'passed' ? `<button class="btn sm" data-sch="${c.id}" data-p="${c.platform}">תזמן פוסט</button>` : ''}</div></div>`).join('') || '<div class="muted">אין סרטונים עדיין — צור בסטודיו.</div>'}</div>`;
    document.querySelectorAll('[data-qa]').forEach(b => b.onclick = () => act(b, () => api(`/creatives/${b.dataset.qa}/qa`, { body: {} }), r => r.pass ? 'עבר QA' : 'נחסם: ' + r.issues.map(i => i.msg).join('; ')).then(route));
    document.querySelectorAll('[data-sch]').forEach(b => b.onclick = () => act(b, () => api('/posts', { body: { creative_id: +b.dataset.sch, platform: b.dataset.p } }), 'הפוסט נוסף ללוח וממתין לאישורך').then(() => location.hash = 'calendar'));
  },

  async images() {
    const cs = await api('/creatives?kind=image');
    $('#view').innerHTML = `<div class="media">${cs.map(c => `<div class="card"><a href="${esc(c.file_path)}" target="_blank"><img src="${esc(c.file_path)}" loading="lazy" alt=""></a><div style="margin-top:8px"><b>${esc(c.product_name)}</b></div><div class="muted small">${esc(c.concept)} · ${c.width}×${c.height}</div><a class="btn ghost sm" style="margin-top:6px" href="${esc(c.file_path)}" download>הורד</a></div>`).join('') || '<div class="muted">אין תמונות עדיין.</div>'}</div>`;
  },

  async social() {
    const [acc, secrets] = await Promise.all([api('/social'), api('/secrets')]);
    const has = n => secrets.find(s => s.name === n)?.set;
    $('#view').innerHTML = `<div class="grid g3">${acc.map(a => `<div class="card"><div class="row"><h3 class="grow" style="margin:0">${{ tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' }[a.platform]}</h3>${badge(a.status)}</div>
      <div style="margin:10px 0">@${esc(a.handle || 'kuriofind')} ${a.display_name ? '· ' + esc(a.display_name) : ''}</div>
      <div class="small muted">מצב פרסום: <b>${{ api_public: 'API ציבורי', api_private_only: 'API — פרטי בלבד עד אישור', manual: 'העלאה ידנית מאומתת' }[a.publish_mode] || a.publish_mode}</b></div>
      ${a.token_expires_at ? `<div class="small muted">תוקף הרשאה: ${date(a.token_expires_at)}</div>` : ''}${a.last_error ? `<div class="small" style="color:var(--coral)">${esc(a.last_error)}</div>` : ''}
      <div class="small" style="margin:10px 0">${SOCIAL_GUIDE[a.platform]}</div>
      <div class="row">${has(a.platform + '_app') ? `<button class="btn sm" data-con="${a.platform}">${a.status === 'connected' ? 'חבר מחדש' : 'התחבר (OAuth רשמי)'}</button>` : `<button class="btn sm ghost" data-app="${a.platform}">הזן פרטי אפליקציית מפתחים</button>`}<button class="btn ghost sm" data-chk="${a.platform}">בדוק</button>${a.status === 'connected' ? `<button class="btn ghost sm" data-dis="${a.platform}">נתק</button>` : ''}</div></div>`).join('')}</div>
      <div id="kit"></div>`;
    const kit = await api('/kit'); const st = await api('/settings'); const sp = st.social_profiles || {};
    const copy = (txt) => `<button class="btn ghost sm" data-copy="${esc(txt)}">העתק</button>`;
    $('#kit').innerHTML = `<div class="card" style="margin-top:16px"><h3>ערכת פרופילים — מוכן להעתקה</h3>
      ${kit.missing.length ? `<div class="small" style="color:var(--amber);margin-bottom:10px">לפני ההרשמה: ${kit.missing.map(esc).join(' · ')}</div>` : ''}
      <div class="row" style="margin-bottom:12px"><a class="btn ghost sm" href="/brand/profile-1080.png" download>תמונת פרופיל 1080</a><a class="btn ghost sm" href="/brand/banner-youtube-2560x1440.png" download>באנר YouTube</a><a class="btn ghost sm" href="/brand/logo-wordmark-dark.png" download>לוגו</a><a class="btn ghost sm" href="${esc(kit.link_in_bio)}" target="_blank">דף הקישורים (link in bio) ↗</a></div>
      <div class="grid g3">${Object.entries(kit.profiles).map(([k, p]) => `<div class="card"><h3>${{ tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' }[k]}</h3>
        <table class="small"><tr><th>שם תצוגה</th><td>${esc(p.display_name)} ${copy(p.display_name)}</td></tr><tr><th>שם משתמש</th><td dir="ltr">${esc(p.username)}</td></tr><tr><th>קטגוריה</th><td>${esc(p.category)}</td></tr><tr><th>קישור</th><td dir="ltr">${esc(p.link)} ${copy(p.link)}</td></tr></table>
        <label>ביו (EN) — ${p.checks.bio_en_len}/${p.limits.bio} ${p.checks.bio_en ? '✓' : '⚠ ארוך מדי'}</label><textarea rows="${k === 'youtube' ? 9 : 3}" readonly>${esc(p.bio_en)}</textarea>${copy(p.bio_en)}
        ${p.bio_he ? `<label>ביו (HE) — ${p.checks.bio_he_len}/${p.limits.bio} ${p.checks.bio_he ? '✓' : '⚠'}</label><textarea rows="3" readonly>${esc(p.bio_he)}</textarea>${copy(p.bio_he)}` : ''}
        ${p.keywords ? `<label>מילות מפתח לערוץ</label><div class="small">${p.keywords.map(esc).join(', ')}</div>` : ''}
        <label>הגדרות חובה</label><ul class="small">${p.settings.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>
      <h3 style="margin-top:16px">כתובות הפרופילים שלך (אחרי שתפתח אותם)</h3><form id="spf" class="row">${['tiktok', 'instagram', 'youtube'].map(k => `<input name="${k}" class="grow" dir="ltr" placeholder="https://www.${k}.com/@kuriofind" value="${esc(sp[k] || '')}">`).join('')}<button class="btn sm">${t('save')}</button></form>
      <div class="small muted">הכתובות יופיעו באתר, בדף הקישורים ובטיוטות הבקשה לרשתות.</div></div>`;
    document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(b.dataset.copy); toast('הועתק'); });
    $('#spf').onsubmit = e => { e.preventDefault(); const d = Object.fromEntries(new FormData(e.target)); for (const [k, v] of Object.entries(d)) if (v && !/^https:\/\/(www\.)?(tiktok|instagram|youtube)\.com\//.test(v)) return toast('כתובת לא תקינה: ' + k, true); act(e.submitter, () => api('/settings/social_profiles', { method: 'PUT', body: { value: d } }), 'נשמר'); };
    document.querySelectorAll('[data-con]').forEach(b => b.onclick = () => act(b, async () => { const r = await api(`/social/${b.dataset.con}/connect`, { body: {} }); location.href = r.url; }));
    document.querySelectorAll('[data-chk]').forEach(b => b.onclick = () => act(b, () => api(`/social/${b.dataset.chk}/check`, { body: {} }), r => r.ok ? 'החשבון תקין' : 'בעיה: ' + r.error).then(route));
    document.querySelectorAll('[data-dis]').forEach(b => b.onclick = () => act(b, () => api(`/social/${b.dataset.dis}/disconnect`, { body: {} }), 'נותק').then(route));
    document.querySelectorAll('[data-app]').forEach(b => b.onclick = () => secretForm(b.dataset.app + '_app'));
  },

  async calendar() {
    const ps = await api('/posts');
    const groups = {}; for (const p of ps) { const d = (p.published_at || p.scheduled_at || p.created_at).slice(0, 10); (groups[d] ||= []).push(p); }
    $('#view').innerHTML = Object.entries(groups).map(([d, list]) => `<div class="card" style="margin-bottom:14px"><h3>${new Date(d).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</h3><div class="tw"><table>${list.map(p => `<tr><td style="width:70px">${p.thumb_path ? `<img src="${esc(p.thumb_path)}" style="width:54px;border-radius:8px">` : ''}</td><td><b>${esc(p.product_name)}</b> · ${esc(p.platform)}<div class="muted small">${esc(p.concept || '')} · ${date(p.scheduled_at)}</div>${p.external_url ? `<a class="small" href="${esc(p.external_url)}" target="_blank" dir="ltr">${esc(p.external_url)}</a>` : ''}${p.last_error ? `<div class="small" style="color:var(--coral)">${esc(p.last_error)}</div>` : ''}</td>
      <td>${badge(p.status)}${p.visibility_verified ? ' <span class="b verified">נראה לציבור ✓</span>' : ''}</td><td>${p.metrics?.views != null ? fmt(p.metrics.views) + ' צפיות' : ''}</td>
      <td class="row">${['needs_confirmation', 'scheduled', 'failed'].includes(p.status) ? `<button class="btn sm coral" data-pub="${p.id}">אשר ופרסם עכשיו</button>` : ''}${['needs_confirmation', 'scheduled', 'failed', 'manual_pending'].includes(p.status) ? `<a class="btn ghost sm" href="${esc(p.file_path)}" download>הורד וידאו</a><button class="btn ghost sm" data-cap="${p.id}">העתק כיתוב</button><button class="btn ghost sm" data-man="${p.id}">פרסמתי ידנית</button><button class="btn ghost sm" data-cx="${p.id}">בטל</button>` : ''}</td></tr>`).join('')}</table></div></div>`).join('') || '<div class="card muted">אין פוסטים. תזמן פוסט מספריית הווידאו או צור קמפיין.</div>';
    const byId = Object.fromEntries(ps.map(p => [p.id, p]));
    document.querySelectorAll('[data-pub]').forEach(b => b.onclick = () => modal(`<h3>אישור פרסום ציבורי</h3><p>הפוסט יתפרסם ב-<b>${esc(byId[b.dataset.pub].platform)}</b> עם קישור האפיליאייט המאומת שלך וגילוי נאות.</p><pre style="white-space:pre-wrap" class="card small">${esc(byId[b.dataset.pub].caption)}</pre><div class="row"><button class="btn coral" id="ok">כן, פרסם</button><button class="btn ghost" id="cx">${t('cancel')}</button></div>`, m => { $('#cx', m).onclick = m.close; $('#ok', m).onclick = e => act(e.target, () => api(`/posts/${b.dataset.pub}/publish`, { body: { confirm: true } }), r => 'סטטוס: ' + (ST[r.status] || r.status) + (r.reason ? ' — ' + r.reason : '') + (r.error ? ' — ' + r.error : '')).then(() => { m.close(); route(); }); }));
    document.querySelectorAll('[data-cap]').forEach(b => b.onclick = () => { navigator.clipboard.writeText(byId[b.dataset.cap].caption); toast('הכיתוב הועתק'); });
    document.querySelectorAll('[data-man]').forEach(b => b.onclick = () => modal(`<h3>סימון פרסום ידני</h3><p class="small">הדבק את הכתובת הציבורית של הפוסט. המערכת תבדוק שהוא באמת נראה לציבור לפני שתסמן "פורסם".</p><input id="u" dir="ltr" placeholder="https://…"><div class="row" style="margin-top:12px"><button class="btn" id="ok">אמת ושמור</button><button class="btn ghost" id="cx">${t('cancel')}</button></div>`, m => { $('#cx', m).onclick = m.close; $('#ok', m).onclick = e => act(e.target, () => api(`/posts/${b.dataset.man}/manual`, { body: { url: $('#u', m).value } }), r => r.status === 'published' ? 'אומת כציבורי ✓' : 'לא אומת: ' + (r.visibility?.reason || '')).then(() => { m.close(); route(); }); }));
    document.querySelectorAll('[data-cx]').forEach(b => b.onclick = () => act(b, () => api(`/posts/${b.dataset.cx}/cancel`, { body: {} })).then(route));
  },

  async campaigns() {
    const [cs, ps] = await Promise.all([api('/campaigns'), api('/products')]);
    $('#view').innerHTML = `<div class="card"><h3>קמפיין אוטומטי חדש</h3><div class="row"><select id="cp" class="grow">${ps.filter(p => !p.specs?.is_product_type).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><button class="btn coral" id="go">🚀 הרץ את מנוע הקמפיין</button></div>
      <div class="muted small" style="margin-top:8px">הערכה → בדיקת זמינות אפיליאייט → אימות קישור → חישוב פוטנציאל עמלה → יצירת קונספטים, וידאו ותמונות → בדיקת טענות (QA) → גילוי נאות → פוסטים לכל פלטפורמה → ממתין לאישורך → פרסום מתוזמן עם מגבלות קצב.</div><div id="steps"></div></div>
      <div class="card tw" style="margin-top:16px"><table><tr><th>#</th><th>קמפיין</th><th>סטטוס</th><th>סרטונים</th><th>פוסטים</th><th></th></tr>${cs.map(c => `<tr><td>${c.id}</td><td>${esc(c.name)}</td><td>${badge(c.status === 'awaiting_approval' ? 'awaiting' : c.status)}</td><td>${c.videos}</td><td>${c.posts}</td><td class="row">${c.status === 'awaiting_approval' ? `<button class="btn sm mint" data-ap="${c.id}">אשר קמפיין</button>` : ''}${['approved', 'running'].includes(c.status) ? `<button class="btn ghost sm" data-pa="${c.id}">השהה</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">אין קמפיינים.</td></tr>'}</table></div>`;
    $('#go').onclick = e => act(e.target, async () => { const r = await api('/campaigns', { body: { productId: +$('#cp').value } }); $('#steps').innerHTML = `<ul class="steps">${(r.steps || []).map(s => `<li>${s.ok ? '✅' : '❌'} ${esc(s.name)} ${s.error ? '— ' + esc(s.error) : ''}</li>`).join('')}</ul>${r.error ? `<div style="color:var(--coral)">${esc(r.error)}</div>` : ''}`; return r; });
    document.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => act(b, () => api(`/campaigns/${b.dataset.ap}/approve`, { body: {} }), 'הקמפיין אושר; הפוסטים תוזמנו').then(route));
    document.querySelectorAll('[data-pa]').forEach(b => b.onclick = () => act(b, () => api(`/campaigns/${b.dataset.pa}/pause`, { body: {} }), 'הושהה').then(route));
  },

  async analytics() {
    const a = await api('/analytics');
    $('#view').innerHTML = `<div class="row" style="margin-bottom:14px"><button class="btn ghost" id="rf">רענן נתוני פלטפורמות</button><span class="muted small">צפיות/לייקים מגיעים מה-API של כל פלטפורמה; קליקים מהמעקב שלנו (ללא בוטים). מעורבות אינה רכישה.</span></div>
      <div class="grid g2"><div class="card"><h3>קליקים — 60 יום</h3>${lineChart(a.clicks.map(r => ({ l: new Date(r.d).toLocaleDateString('he-IL'), v: r.human })))}</div><div class="card"><h3>קליקים לפי מקור</h3>${barList(a.byPlatform.map(r => ({ l: r.platform, v: r.clicks })))}</div></div>
      <div class="card tw" style="margin-top:16px"><h3>ביצועי פוסטים וקריאייטיבים</h3><table><tr><th>פוסט</th><th>פלטפורמה</th><th>מוצר</th><th>קונספט</th><th>צפיות</th><th>לייקים</th><th>תגובות</th><th>שיתופים</th><th>קליקים</th><th>CTR</th></tr>${a.performance.map(r => `<tr><td><a href="${esc(r.external_url || '#')}" target="_blank">#${r.post_id}</a></td><td>${r.platform}</td><td>${esc(r.product)}</td><td>${esc(r.concept)}</td><td>${fmt(r.metrics?.views)}</td><td>${fmt(r.metrics?.likes)}</td><td>${fmt(r.metrics?.comments)}</td><td>${fmt(r.metrics?.shares)}</td><td><b>${r.clicks}</b></td><td>${r.ctr_pct != null ? r.ctr_pct + '%' : '—'}</td></tr>`).join('') || '<tr><td colspan="10" class="muted">אין עדיין פוסטים שפורסמו.</td></tr>'}</table></div>`;
    $('#rf').onclick = e => act(e.target, () => api('/analytics/refresh', { body: {} }), r => `עודכנו ${r.updated}/${r.total}`).then(route);
  },

  async earnings() {
    const [s, list, ns] = await Promise.all([api('/earnings?days=30'), api('/earnings/list'), api('/networks')]);
    const tot = st => s.allTime.filter(r => r.status === st).reduce((a, r) => a + +r.total, 0);
    $('#view').innerHTML = `<div class="grid g4">${[['pending', 'ממתין (מדווח)'], ['approved', 'מאושר'], ['paid', 'שולם'], ['rejected', 'נדחה/בוטל']].map(([k, l]) => `<div class="card kpi"><div class="l">${l}</div><div class="v">$${fmt(tot(k), 2)}</div></div>`).join('')}</div>
      <div class="card" style="margin-top:12px">${esc(s.note)} עמלה "ממתינה" עדיין עלולה להתבטל (החזרות/ביטולים).</div>
      <div class="grid g2" style="margin-top:16px"><div class="card"><h3>סנכרון מה-API של הרשתות</h3><button class="btn" id="sy">סנכרן עכשיו (Awin / Impact / CJ)</button><div class="muted small" style="margin-top:8px">דורש טוקן API של כל רשת בעמוד אבטחה. רץ אוטומטית כל 6 שעות.</div><div id="syo" class="small"></div></div>
      <div class="card"><h3>ייבוא דוח CSV רשמי</h3><select id="in">${ns.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('')}</select><label>Amazon: Associates Central → Reports → Earnings → Download (CSV)</label><input type="file" id="cf" accept=".csv,.tsv,text/csv"><button class="btn ghost" id="im" style="margin-top:8px">ייבא</button></div></div>
      <div class="card tw" style="margin-top:16px"><h3>עסקאות</h3><table><tr><th>תאריך</th><th>רשת</th><th>מכירה</th><th>עמלה</th><th>סטטוס</th><th>מקור</th></tr>${list.map(r => `<tr><td>${date(r.order_date)}</td><td>${r.network_id}</td><td>${fmt(r.sale_amount, 2)}</td><td><b>${fmt(r.commission, 2)} ${r.currency}</b></td><td>${badge(r.status)}</td><td class="small">${r.source === 'network_api' ? 'API רשת' : 'דוח CSV'}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">אין עמלות מדווחות. לא מוצגות הערכות או נתונים מדומים.</td></tr>'}</table></div>`;
    $('#sy').onclick = e => act(e.target, () => api('/earnings/sync', { body: {} })).then(r => r && ($('#syo').textContent = JSON.stringify(r)));
    $('#im').onclick = e => act(e.target, async () => { const f = $('#cf').files[0]; if (!f) throw new Error('בחר קובץ'); return api('/earnings/import', { body: { network_id: $('#in').value, csv: await f.text() } }); }, r => `יובאו ${r.imported} שורות`).then(route);
  },

  async payouts() {
    const [ps, ns] = await Promise.all([api('/payouts'), api('/networks')]);
    $('#view').innerHTML = `<div class="card"><h3>רישום תשלום שהתקבל בפועל</h3><form id="pf" class="row"><select name="network_id" style="width:auto">${ns.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join('')}</select><input name="amount" type="number" step="0.01" placeholder="סכום" style="width:120px"><select name="currency" style="width:auto"><option>USD</option><option>EUR</option><option>GBP</option><option>ILS</option></select><input name="paid_at" type="date" style="width:auto"><input name="reference" placeholder="אסמכתא מהדוח/בנק" class="grow"><button class="btn">שמור</button></form><div class="muted small">הזן רק תשלומים שהגיעו לחשבון הבנק / Payoneer, לפי דוח התשלומים של הרשת.</div></div>
      <div class="card tw" style="margin-top:16px"><table><tr><th>תאריך</th><th>רשת</th><th>סכום</th><th>אסמכתא</th><th>מקור</th></tr>${ps.map(p => `<tr><td>${date(p.paid_at)}</td><td>${p.network_id}</td><td><b>${fmt(p.amount, 2)} ${p.currency}</b></td><td>${esc(p.external_id)}</td><td class="small">${esc(p.source)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">עדיין לא התקבלו תשלומים.</td></tr>'}</table></div>`;
    $('#pf').onsubmit = e => { e.preventDefault(); act(e.submitter, () => api('/payouts', { body: Object.fromEntries(new FormData(e.target)) }), 'נשמר').then(route); };
  },

  async rules() {
    const [rs, st] = await Promise.all([api('/rules'), api('/settings')]);
    const L = st.limits || {};
    $('#view').innerHTML = `<div class="grid g2"><div class="card"><h3>מגבלות קמפיין (נגד ספאם)</h3><form id="lf">${[['max_posts_per_day_per_platform', 'מקסימום פוסטים ליום לכל פלטפורמה'], ['min_hours_between_posts', 'מינימום שעות בין פוסטים'], ['max_new_campaigns_per_day', 'מקסימום קמפיינים חדשים ליום'], ['max_creatives_per_product', 'מקסימום קריאייטיבים למוצר']].map(([k, l]) => `<label>${l}</label><input type="number" name="${k}" value="${L[k] ?? ''}">`).join('')}<label><input type="checkbox" name="appr" ${st.require_user_approval_before_publish ? 'checked' : ''} style="width:auto"> לדרוש את אישורי לפני כל פרסום</label><button class="btn" style="margin-top:12px">${t('save')}</button></form>
      <div class="muted small" style="margin-top:10px">המערכת לעולם לא שולחת הודעות פרטיות, לא מגיבה בקבוצות ולא מפרסמת בקהילות. רק פוסטים בחשבונות המותג שלך.</div></div>
      <div class="card"><h3>כללים</h3>${rs.map(r => `<div class="row" style="margin-bottom:10px"><label style="margin:0" class="grow"><input type="checkbox" data-r="${r.id}" ${r.enabled ? 'checked' : ''} style="width:auto"> ${esc(r.name)}</label><span class="code">${esc(JSON.stringify(r.rule))}</span></div>`).join('')}<button class="btn ghost" id="rn">הרץ כללים עכשיו</button></div></div>`;
    $('#lf').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); act(e.submitter, async () => { await api('/settings/limits', { method: 'PUT', body: { value: Object.fromEntries(['max_posts_per_day_per_platform', 'min_hours_between_posts', 'max_new_campaigns_per_day', 'max_creatives_per_product'].map(k => [k, +f.get(k)])) } }); await api('/settings/require_user_approval_before_publish', { method: 'PUT', body: { value: f.get('appr') === 'on' } }); }, 'נשמר'); };
    document.querySelectorAll('[data-r]').forEach(c => c.onchange = () => api(`/rules/${c.dataset.r}`, { method: 'PATCH', body: { enabled: c.checked } }).then(() => toast('עודכן')));
    $('#rn').onclick = e => act(e.target, () => api('/rules/run', { body: {} }), r => r.length ? r.join(' · ') : 'אין פעולות נדרשות');
  },

  async agents(params) {
    const [a, log] = await Promise.all([api('/agents'), api('/activity' + (params.agent ? '?agent=' + params.agent : ''))]);
    $('#view').innerHTML = `<div class="grid g4">${Object.entries(a.agents).map(([k, l]) => { const s = a.stats.find(x => x.agent === k); return `<a class="card" href="#agents?agent=${k}" style="text-decoration:none;color:inherit"><b>${esc(l)}</b><div class="muted small">${s ? `${s.actions} פעולות ב-7 ימים${s.errors ? ` · <span style="color:var(--red)">${s.errors} שגיאות</span>` : ''}<br>אחרון: ${date(s.last)}` : 'לא פעל השבוע'}</div></a>`; }).join('')}</div>
      <div class="card tw" style="margin-top:16px"><h3>יומן פעילות ${params.agent ? '— ' + esc(a.agents[params.agent] || params.agent) + ' <a href="#agents" class="small">(הכל)</a>' : ''}</h3><table><tr><th>זמן</th><th>סוכן</th><th>פעולה</th><th>הודעה</th></tr>${log.map(l => `<tr><td class="small">${date(l.created_at)}</td><td>${esc(a.agents[l.agent] || l.agent)}</td><td>${badge(l.level === 'error' ? 'error' : l.level === 'warn' ? 'pending' : l.level === 'audit' ? 'awaiting' : 'verified')} <span class="small">${esc(l.action)}</span></td><td>${esc(l.message)}</td></tr>`).join('')}</table></div>`;
  },

  async settings() {
    const st = await api('/settings'); const b = st.business || {}; const d = st.discovery || {};
    $('#view').innerHTML = `<div class="grid g2"><div class="card"><h3>פרטי העסק (מופיעים במדיניות הפרטיות ובדף יצירת קשר)</h3><form id="bf">
      <label>שם משפטי (כפי שרשום כעוסק מורשה)</label><input name="legal_name" value="${esc(b.legal_name || '')}"><label>מדינה</label><input name="country" value="${esc(b.country || 'Israel')}"><label>אימייל עסקי לפניות</label><input name="contact_email" type="email" value="${esc(b.contact_email || '')}" dir="ltr">
      <div class="muted small">מספר עוסק, כתובת וטלפון לא נשמרים כאן ולא מוצגים באתר. הם נדרשים רק בטפסי ההרשמה של התוכניות.</div><button class="btn" style="margin-top:12px">${t('save')}</button></form></div>
      <div class="card"><h3>גילוי מוצרים</h3><form id="df"><label>ציון מינימלי להכשרת מוצר</label><input name="min" type="number" value="${d.min_score_to_qualify ?? 55}"><label>מונחים למעקב (באנגלית, מופרדים בפסיק)</label><input name="watch" value="${esc((d.watch_terms || []).join(', '))}" dir="ltr"><button class="btn" style="margin-top:12px">${t('save')}</button></form></div>
      <div class="card"><h3>סטטוס ביקורת API של פלטפורמות</h3><div class="small muted">סמן רק אחרי שקיבלת אישור רשמי מ-TikTok/YouTube. עד אז הפרסום דרך API נשאר פרטי.</div><label><input type="checkbox" id="ya" ${st.youtube_api_audited ? 'checked' : ''} style="width:auto"> פרויקט ה-YouTube API שלי עבר ביקורת (Audit)</label><label><input type="checkbox" id="ta" ${st.tiktok_api_audited ? 'checked' : ''} style="width:auto"> אפליקציית TikTok שלי עברה Audit ל-Content Posting API</label></div>
      <div class="card"><h3>גיבוי ושחזור</h3><a class="btn ghost" href="/api/backup">הורד גיבוי (JSON, ללא סודות)</a><label>שחזור מקובץ גיבוי</label><input type="file" id="rf" accept="application/json"><button class="btn ghost" id="rs" style="margin-top:8px">שחזר</button><div class="muted small">בנוסף, Railway מגבה את מסד הנתונים. מומלץ להפעיל Backups ב-Postgres בלוח Railway.</div></div></div>`;
    $('#bf').onsubmit = e => { e.preventDefault(); act(e.submitter, () => api('/settings/business', { method: 'PUT', body: { value: Object.fromEntries(new FormData(e.target)) } }), 'נשמר'); };
    $('#df').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); act(e.submitter, () => api('/settings/discovery', { method: 'PUT', body: { value: { min_score_to_qualify: +f.get('min'), watch_terms: f.get('watch').split(',').map(s => s.trim()).filter(Boolean) } } }), 'נשמר'); };
    $('#ya').onchange = e => api('/settings/youtube_api_audited', { method: 'PUT', body: { value: e.target.checked } }).then(() => toast('עודכן'));
    $('#ta').onchange = e => api('/settings/tiktok_api_audited', { method: 'PUT', body: { value: e.target.checked } }).then(() => toast('עודכן'));
    $('#rs').onclick = e => act(e.target, async () => { const f = $('#rf').files[0]; if (!f) throw new Error('בחר קובץ'); return api('/restore', { body: JSON.parse(await f.text()) }); }, r => `שוחזרו ${r.restored} רשומות`);
  },

  async security() {
    const [sec, rep] = await Promise.all([api('/secrets'), api('/integrations')]);
    const groups = {}; for (const i of rep.items) (groups[i.group] ||= []).push(i);
    $('#view').innerHTML = `<div class="card"><h3>דוח סטטוס אינטגרציות</h3><div class="row" style="margin-bottom:10px">${Object.entries(rep.counts).map(([k, n]) => `${badge(k)} <b>${n}</b>`).join(' &nbsp; ')}</div>
      ${Object.entries(groups).map(([g, items]) => `<h4 style="margin:16px 0 6px">${esc(g)}</h4><div class="tw"><table>${items.map(i => `<tr><td style="width:30%"><b>${esc(i.label)}</b></td><td style="width:160px">${badge(i.status)}</td><td class="small">${esc(i.detail)}${i.action ? `<div style="color:var(--amber)">← ${esc(i.action)}</div>` : ''}</td></tr>`).join('')}</table></div>`).join('')}</div>
      <div class="card" style="margin-top:16px"><h3>מפתחות וסודות (מוצפנים AES-256-GCM, לא מוצגים לעולם)</h3><table>${sec.map(s => `<tr><td><span class="code">${s.name}</span><div class="muted small">${SECRET_HELP[s.name] || ''}</div></td><td>${s.set ? badge('verified') + ' <span class="small muted">' + date(s.updated_at) + '</span>' : badge('not_connected')}</td><td class="row"><button class="btn ghost sm" data-set="${s.name}">${s.set ? 'החלף' : 'הזן'}</button>${s.set ? `<button class="btn ghost sm" data-del="${s.name}">מחק</button>` : ''}</td></tr>`).join('')}</table></div>`;
    document.querySelectorAll('[data-set]').forEach(b => b.onclick = () => secretForm(b.dataset.set));
    document.querySelectorAll('[data-del]').forEach(b => b.onclick = () => act(b, () => api('/secrets/' + b.dataset.del, { method: 'DELETE' }), 'נמחק').then(route));
  },
};

// ---------- Shared components ----------
function scoreCard(p) {
  const b = p.score_breakdown || {};
  const comp = Object.entries(b.components || {});
  return `<div class="card"><div class="row"><b class="grow">${esc(p.name)}</b><span class="score">${p.viral_score ?? '—'}</span></div><div class="muted small">ביטחון ${p.score_confidence ?? '—'}% · כיסוי נתונים ${b.coverage ?? '—'}% · ${b.sources ?? 0} מקורות עצמאיים</div>
    ${comp.map(([k, v]) => `<div style="margin-top:8px"><div class="row small" style="justify-content:space-between"><span>${COMP[k] || k}</span><b>${Math.round(v)}</b></div><div class="bar"><i style="width:${v}%"></i></div>${(b.evidence?.[k] || []).map(e => `<div class="evid">${esc(e)}</div>`).join('')}</div>`).join('')}
    ${(b.signals || []).map(s => `<div class="evid">🔗 <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.source)}</a>: ${fmt(s.value)} (בסיס ${fmt(s.baseline)})</div>`).join('')}
    ${(b.errors || []).length ? `<div class="evid" style="color:var(--amber)">מקורות שנכשלו: ${b.errors.map(e => esc(e.source)).join(', ')}</div>` : ''}
    ${p.id ? `<button class="btn ghost sm" style="margin-top:10px" data-listing="${p.id}" data-name="${esc(p.name)}" data-cat="${esc(p.category || '')}">קשר לרישום מוצר אמיתי →</button>` : ''}</div>`;
}
const COMP = { trend_growth: 'צמיחת מגמה', search_interest: 'עניין/חיפוש', social_engagement: 'מעורבות חברתית', uniqueness: 'ייחודיות', commission: 'פוטנציאל עמלה', merchant_reliability: 'אמינות מוכר/תוכנית', price: 'אטרקטיביות מחיר', competition: 'תחרות (הפוך)', ad_potential: 'פוטנציאל פרסומי' };
function bindLinkToListing() { document.querySelectorAll('[data-listing]').forEach(b => b.onclick = () => productForm({ name: '', category: b.dataset.cat, specs: { trend_term: b.dataset.name.toLowerCase() } }, `מוצר ספציפי מסוג "${b.dataset.name}"`)); }

function productForm(p, hint) {
  const f = (k, l, type = 'text', extra = '') => `<div><label>${l}</label><input name="${k}" type="${type}" value="${esc(p[k] ?? '')}" ${extra}></div>`;
  const m = modal(`<h3>${p.id ? 'עריכת מוצר' : 'מוצר חדש'}</h3>${hint ? `<div class="muted small">${esc(hint)}</div>` : ''}<form id="pf"><div class="grid g2" style="gap:0 14px">
    ${f('name', 'שם המוצר (כפי שמופיע אצל המוכר) *')}${f('merchant', 'מוכר (למשל Amazon)')}${f('original_url', 'כתובת עמוד המוצר המקורית', 'url', 'dir="ltr"')}${f('merchant_domain', 'דומיין המוכר (למשל amazon.com)', 'text', 'dir="ltr"')}
    ${f('price', 'מחיר', 'number', 'step="0.01"')}${f('commission_rate', 'אחוז עמלה (לפי טבלת התוכנית)', 'number', 'step="0.1"')}
    <div><label>רשת/תוכנית</label><select name="network_id"><option value="">—</option>${['amazon_us', 'awin', 'impact', 'cj', 'aliexpress', 'direct'].map(n => `<option ${p.network_id === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <div><label>קטגוריה</label><select name="category">${['gadgets', 'smart_home', 'kitchen', 'beauty', 'travel', 'accessories', 'everyday', 'lifestyle', 'home_improvement', 'watches'].map(c => `<option ${p.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div><label>זכויות תמונות</label><select name="image_rights">${[['none', 'אין — לא להשתמש בתמונות'], ['merchant_feed', 'מפיד/API רשמי של הרשת'], ['own_photo', 'צילום שלי'], ['licensed', 'ברישיון'], ['generated', 'נוצר ב-AI']].map(([v, l]) => `<option value="${v}" ${p.image_rights === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div><label>סטטוס</label><select name="status">${['candidate', 'qualified', 'approved', 'promoting', 'paused', 'unavailable', 'rejected'].map(s => `<option value="${s}" ${p.status === s ? 'selected' : ''}>${ST[s] || s}</option>`).join('')}</select></div></div>
    <label>תיאור קצר</label><textarea name="description" rows="2">${esc(p.description || '')}</textarea>
    <label>מפרט — שורה לכל נתון, בפורמט מפתח: ערך (רק נתונים מהעמוד הרשמי של המוכר/היצרן)</label><textarea name="specs" rows="5" dir="ltr">${esc(Object.entries(p.specs || {}).filter(([k]) => !['is_product_type'].includes(k)).map(([k, v]) => `${k}: ${v}`).join('\n'))}</textarea>
    <label>תנאי עמלה / הגבלות שיווק</label><input name="marketing_restrictions" value="${esc(p.marketing_restrictions || '')}">
    <div class="row" style="margin-top:14px"><button class="btn">${t('save')}</button><button type="button" class="btn ghost" id="cx">${t('cancel')}</button></div></form>`);
  $('#cx', m).onclick = m.close;
  $('#pf', m).onsubmit = e => {
    e.preventDefault(); const d = Object.fromEntries(new FormData(e.target));
    d.specs = Object.fromEntries(d.specs.split('\n').map(l => l.split(/:(.*)/s).map(s => s.trim())).filter(([k, v]) => k && v)); for (const k of ['price', 'commission_rate']) d[k] = d[k] === '' ? null : +d[k];
    if (!d.network_id) d.network_id = null;
    act(e.submitter, () => p.id ? api('/products/' + p.id, { method: 'PATCH', body: d }) : api('/products', { body: d }), 'נשמר').then(r => { if (r) { m.close(); location.hash = 'products?open=' + (r.id || p.id); route(); } });
  };
}

async function productDetail(id) {
  const d = await api('/products/' + id); const p = d.product;
  const m = modal(`<div class="row"><h3 class="grow" style="margin:0">${esc(p.name)}</h3>${badge(p.status)}<button class="btn ghost sm" id="ed">ערוך</button></div>
    <div class="muted small" style="margin:6px 0 12px">${esc(p.merchant || '')} · ${p.price != null ? '$' + p.price : ''} · ${p.commission_rate != null ? p.commission_rate + '% עמלה' : ''} · ${esc(p.network_id || '')}</div>
    <div class="row"><button class="btn sm" id="sc">חשב ציון ויראליות</button><button class="btn sm coral" id="ad">צור פרסומות</button><button class="btn sm ghost" id="cp">הרץ קמפיין</button><label class="btn sm ghost" style="margin:0;color:var(--mist)">העלה תמונה<input type="file" id="up" accept="image/png,image/jpeg" hidden></label></div>
    <div style="margin-top:14px">${scoreCard(p)}</div>
    <h4>קישורים</h4>${d.links.map(l => `<div class="row small">${badge(l.status)} <span class="code">/go/${esc(l.slug)}</span> <span dir="ltr" class="muted">${esc(l.affiliate_url)}</span></div>`).join('') || '<div class="muted small">אין קישור. הוסף בעמוד "קישורי אפיליאייט".</div>'}
    <h4>קריאייטיבים</h4><div class="media">${d.creatives.filter(c => c.kind === 'video' && c.platform === 'tiktok').map(c => `<div><video src="${esc(c.file_path)}" poster="${esc(c.thumb_path)}" controls preload="none"></video><div class="small">${esc(c.concept)} ${badge(c.qa_status)}</div></div>`).join('') || '<div class="muted small">אין.</div>'}</div>`);
  $('#ed', m).onclick = () => { m.close(); productForm(p); };
  $('#sc', m).onclick = e => act(e.target, () => api(`/products/${id}/score`, { body: {} }), r => `ציון ${r.score} (ביטחון ${r.confidence}%)`).then(() => { m.close(); productDetail(id); });
  $('#ad', m).onclick = e => act(e.target, () => api(`/products/${id}/ads`, { body: { lang: 'en', concepts: 3 } }), r => `נוצרו ${r.concepts} קונספטים`).then(() => { m.close(); productDetail(id); });
  $('#cp', m).onclick = () => { m.close(); location.hash = 'campaigns'; };
  $('#up', m).onchange = e => { const fd = new FormData(); fd.append('file', e.target.files[0]); act(null, () => api(`/products/${id}/image`, { body: fd }), 'התמונה הועלתה. ודא שסימנת זכויות שימוש מתאימות.').then(() => { m.close(); productDetail(id); }); };
}

const SECRET_HELP = {
  aliexpress_api: 'AliExpress Portals → Account → API: App Key + App Secret (נדרש ליצירת קישורים ונתוני מוצר אוטומטיים)',
  ebay_api: 'developer.ebay.com → Application Keys (Production) + EPN Campaign ID',
  anthropic_api_key: 'Claude — קופי מתקדם והבנת פקודות חופשיות. console.anthropic.com → API Keys',
  openai_api_key: 'קריינות AI (TTS). platform.openai.com → API keys',
  youtube_api_key: 'מחקר מגמות ב-YouTube. Google Cloud → APIs & Services → Credentials → API key (הפעל YouTube Data API v3)',
  reddit_app: 'JSON: {"client_id":"…","client_secret":"…"} מ-reddit.com/prefs/apps',
  youtube_app: 'JSON: {"client_id":"…","client_secret":"…"} — OAuth Client (Web) ב-Google Cloud',
  instagram_app: 'JSON: {"client_id":"…","client_secret":"…"} — Instagram App ID/Secret מ-developers.facebook.com',
  tiktok_app: 'JSON: {"client_id":"<client_key>","client_secret":"…"} מ-developers.tiktok.com',
  awin_api: 'JSON: {"publisher_id":"…","token":"…"} — Awin → API Credentials',
  impact_api: 'JSON: {"account_sid":"…","auth_token":"…"} — impact.com → Settings → API',
  cj_api: 'JSON: {"publisher_id":"…","token":"…"} — CJ Personal Access Token',
};
function secretForm(name) {
  const isJson = /_app$|_api$/.test(name);
  const m = modal(`<h3>הזנת סוד: <span class="code">${name}</span></h3><div class="small muted">${esc(SECRET_HELP[name] || '')}</div><div class="small" style="margin:8px 0">הערך מוצפן בשרת ולא יוצג שוב. לעולם לא נרשם ביומנים.</div>
    ${isJson ? `<div class="grid g2" style="gap:0 12px">${(name === 'impact_api' ? ['account_sid', 'auth_token'] : name === 'aliexpress_api' ? ['app_key', 'app_secret'] : name === 'ebay_api' ? ['client_id', 'client_secret', 'campaign_id'] : /_api$/.test(name) ? ['publisher_id', 'token'] : ['client_id', 'client_secret']).map(k => `<div><label>${k}</label><input data-k="${k}" type="${/secret|token/.test(k) ? 'password' : 'text'}" dir="ltr" autocomplete="off"></div>`).join('')}</div>` : `<input id="v" type="password" dir="ltr" autocomplete="off">`}
    ${/_app$/.test(name) ? `<div class="small" style="margin-top:8px">Redirect URI להגדרה באפליקציה: <span class="code">${location.origin}/oauth/${name.replace('_app', '')}/callback</span></div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn" id="ok">${t('save')}</button><button class="btn ghost" id="cx">${t('cancel')}</button></div>`);
  $('#cx', m).onclick = m.close;
  $('#ok', m).onclick = e => { const value = isJson ? Object.fromEntries([...m.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()])) : $('#v', m).value; act(e.target, () => api('/secrets/' + name, { method: 'PUT', body: { value } }), 'נשמר ומוצפן').then(() => { m.close(); route(); }); };
}

const NET_GUIDE = {
  amazon_us: `<b>הרשמה:</b> affiliate-program.amazon.com → Sign up. אפשר להתחיל לייצר קישורים מיד אחרי ההרשמה. הבדיקה הסופית של אמזון מתבצעת רק אחרי 3 מכירות מזכות בתוך 180 יום (הזמנות שלך לא נחשבות). בשלב הזה סמן "פעיל — בבדיקה סופית". <b>האתר:</b> צריך תוכן מקורי ועדכני (כלל אצבע: לפחות 10 פוסטים). <b>רשתות:</b> כתובת מדויקת של הפרופיל, ציבורי, ובדרך כלל לפחות 500 עוקבים אורגניים. <b>אחרי דחייה אמזון לא בודקת שוב</b>, אפשר רק להגיש בקשה חדשה.`,
  aliexpress: `<b>הרשמה:</b> portals.aliexpress.com → Join/Sign in עם חשבון AliExpress רגיל. מזינים ערוץ קידום (האתר או רשת חברתית), מאשרים את ההסכם ומחכים לבדיקה ידנית. אחרי האישור יוצרים Tracking ID (Account → Tracking ID). <b>תשלום:</b> העברה בנקאית בינלאומית (SWIFT). בדוק בדשבורד את הסף ואת העמלה על כל משיכה. <b>שים לב:</b> לא כל מוצר מזכה בעמלה. בודקים ב-portals.aliexpress.com/linkchecker.htm.`,
  awin: 'מקבל מפרסמים בינלאומיים; תשלום דרך Payoneer/העברה בינלאומית, סף מינימלי נמוך ($20), תשלום פעמיים בחודש. לפעמים דמי הרשמה קטנים שמוחזרים. כל מותג מאשר בנפרד. API דיווח זמין.',
  impact: 'מקבל מפרסמים מישראל; משיכה מ-$10 ב-PayPal/העברה. כל מותג מאשר בנפרד וחלקם מאשרים רק אתרים/ערוצים עם קהל. API דיווח זמין.',
  cj: 'מקבל מפרסמים בינלאומיים; תשלום דרך Payoneer. סף תשלום גבוה יותר ($50–100). כל מפרסם מאשר בנפרד. API דיווח זמין.',
  aliexpress: 'AliExpress Portals ישירות או דרך Awin/CJ. עמלות משתנות לפי קטגוריה (כמה אחוזים), עוגייה קצרה, משיכה מ-$16. שים לב: לא כל המוצרים מזכים בעמלה ויש ניכויים על "spam".',
  direct: 'תוכניות ישירות של מותגים (לרוב דרך Shopify/Refersion/PartnerStack). מאשרים כל אחת לגופה.',
};
const SOCIAL_GUIDE = {
  tiktok: 'Content Posting API: עד שהאפליקציה עוברת Audit של TikTok, פוסטים דרך API יוצאים פרטיים (SELF_ONLY) ובחשבון פרטי. עד אז: הורדת הסרטון + כיתוב, העלאה ידנית, ואימות הכתובת כאן. התוכן מסומן כתוכן AI וכתוכן ממותג.',
  instagram: 'Instagram API (Instagram Login): דורש חשבון Business/Creator. לאפליקציה שמשרתת רק את החשבון שלך מספיקה גישה רגילה — אין צורך ב-App Review. Reels מתפרסמים עם תווית AI.',
  youtube: 'YouTube Data API: פרויקט שלא עבר ביקורת — הסרטונים ננעלים כפרטיים. עד האישור: העלאה ידנית ב-YouTube Studio ואימות הכתובת כאן. מסמנים "תוכן סינתטי".',
};

boot().catch(() => renderLogin());

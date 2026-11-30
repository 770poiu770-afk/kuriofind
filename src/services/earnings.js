// Commission & payout reporting from network APIs (Awin, impact.com, CJ) and official report CSV exports
// (Amazon Associates has no reporting API for new accounts). Never estimates or simulates revenue.
import { q, one, many } from '../db.js';
import { http, log, getSecret, recordIntegration } from '../lib/core.js';

const mapStatus = s => {
  s = String(s || '').toLowerCase();
  if (/paid|settled|locked/.test(s)) return 'paid';
  if (/approv|confirm|valid|closed/.test(s)) return 'approved';
  if (/declin|reject|revers|cancel|void/.test(s)) return 'rejected';
  return 'pending';
};

async function upsert(network_id, rows) {
  let n = 0;
  for (const r of rows) {
    await q(`INSERT INTO commissions(network_id,external_id,order_date,sale_amount,commission,currency,status,source,raw)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             ON CONFLICT (network_id,external_id) DO UPDATE SET status=EXCLUDED.status, commission=EXCLUDED.commission, sale_amount=EXCLUDED.sale_amount, raw=EXCLUDED.raw, imported_at=now()`,
    [network_id, String(r.external_id), r.order_date, r.sale_amount, r.commission, r.currency || 'USD', r.status, r.source, JSON.stringify(r.raw || {})]);
    n++;
  }
  return n;
}

export const syncers = {
  async awin() {
    const c = await getSecret('awin_api', { json: true });
    if (!c) return { skipped: 'no credentials' };
    const end = new Date(), start = new Date(Date.now() - 30 * 86400000);
    const fmt = d => d.toISOString().slice(0, 19);
    const rows = await http(`https://api.awin.com/publishers/${c.publisher_id}/transactions/?startDate=${fmt(start)}&endDate=${fmt(end)}&timezone=UTC`, { headers: { authorization: `Bearer ${c.token}` } });
    const n = await upsert('awin', (rows || []).map(t => ({ external_id: t.id, order_date: t.transactionDate, sale_amount: t.saleAmount?.amount, commission: t.commissionAmount?.amount, currency: t.commissionAmount?.currency, status: t.paidToPublisher ? 'paid' : mapStatus(t.commissionStatus), source: 'network_api', raw: t })));
    await recordIntegration('awin_reporting', 'verified', `סנכרון API הצליח (${n} עסקאות ב-30 יום)`);
    return { imported: n };
  },
  async impact() {
    const c = await getSecret('impact_api', { json: true });
    if (!c) return { skipped: 'no credentials' };
    const auth = 'Basic ' + Buffer.from(`${c.account_sid}:${c.auth_token}`).toString('base64');
    const start = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 19) + 'Z';
    const r = await http(`https://api.impact.com/Mediapartners/${c.account_sid}/Actions?ActionDateStart=${start}&PageSize=1000`, { headers: { authorization: auth, accept: 'application/json' } });
    const n = await upsert('impact', (r.Actions || []).map(a => ({ external_id: a.Id, order_date: a.EventDate, sale_amount: +a.Amount, commission: +a.Payout, currency: a.Currency, status: a.State === 'APPROVED' && a.ClearedDate ? 'paid' : mapStatus(a.State), source: 'network_api', raw: a })));
    await recordIntegration('impact_reporting', 'verified', `סנכרון API הצליח (${n} פעולות ב-30 יום)`);
    return { imported: n };
  },
  async cj() {
    const c = await getSecret('cj_api', { json: true });
    if (!c) return { skipped: 'no credentials' };
    const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 19) + 'Z', before = new Date().toISOString().slice(0, 19) + 'Z';
    const query = `{ publisherCommissions(forPublishers: ["${c.publisher_id}"], sincePostingDate: "${since}", beforePostingDate: "${before}") { records { commissionId postingDate saleAmountUsd pubCommissionAmountUsd actionStatus } } }`;
    const r = await http('https://commissions.api.cj.com/query', { method: 'POST', headers: { authorization: `Bearer ${c.token}` }, json: { query } });
    const recs = r.data?.publisherCommissions?.records || [];
    const n = await upsert('cj', recs.map(x => ({ external_id: x.commissionId, order_date: x.postingDate, sale_amount: x.saleAmountUsd, commission: x.pubCommissionAmountUsd, status: mapStatus(x.actionStatus), source: 'network_api', raw: x })));
    await recordIntegration('cj_reporting', 'verified', `סנכרון API הצליח (${n} עמלות)`);
    return { imported: n };
  },
};

export async function syncAll() {
  const out = {};
  for (const [k, fn] of Object.entries(syncers)) {
    try { out[k] = await fn(); } catch (e) { out[k] = { error: e.message }; await log('analytics', 'earnings_sync_failed', `סנכרון ${k} נכשל: ${e.message}`, {}, 'error'); await recordIntegration(`${k}_reporting`, 'requires_action', e.message); }
  }
  await log('analytics', 'earnings_sync', 'סנכרון עמלות הושלם', out);
  return out;
}

// Minimal RFC4180 CSV parser.
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; } else cell += ch; }
    else if (ch === '"') inQ = true;
    else if (ch === ',' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}

// Amazon Associates "Earnings Report" CSV (Associates Central → Reports → Download).
// Each row is a shipped/returned item; Amazon commissions are reported as earned when shipped.
export function parseAmazonEarnings(text) {
  const rows = parseCsv(text);
  const hi = rows.findIndex(r => r.some(c => /^(ASIN|Name)$/i.test(c.trim())));
  if (hi < 0) throw new Error('לא זוהה דוח Earnings של אמזון (חסרה כותרת ASIN)');
  const H = rows[hi].map(h => h.trim().toLowerCase());
  const col = (...names) => H.findIndex(h => names.some(n => h === n || h.includes(n)));
  const ci = { asin: col('asin'), name: col('name'), date: col('date shipped', 'date'), price: col('price($)', 'price'), items: col('items shipped', 'items'), returns: col('returns'), rev: col('revenue($)', 'revenue'), fee: col('ad fees($)', 'ad fees', 'earnings'), tag: col('tracking id', 'tag') };
  if (ci.fee < 0) throw new Error('חסרה עמודת Ad Fees בדוח');
  const num = s => parseFloat(String(s || '0').replace(/[$,]/g, '')) || 0;
  return rows.slice(hi + 1).map((r, i) => ({
    external_id: `${r[ci.asin]}|${r[ci.date]}|${r[ci.tag] || ''}|${i}`,
    order_date: r[ci.date] ? new Date(r[ci.date]) : null, sale_amount: num(r[ci.rev]), commission: num(r[ci.fee]),
    status: num(r[ci.fee]) < 0 || num(r[ci.returns]) > 0 ? 'rejected' : 'approved', source: 'csv_import', raw: { asin: r[ci.asin], name: r[ci.name], tag: r[ci.tag] },
  })).filter(x => x.commission !== 0 || x.sale_amount !== 0);
}

export async function importCsv(network_id, text) {
  let rows;
  if (network_id === 'amazon_us') rows = parseAmazonEarnings(text);
  else {
    const all = parseCsv(text); const H = all[0].map(h => h.trim().toLowerCase());
    const f = n => H.findIndex(h => h.includes(n));
    const [id, date, sale, com, st] = [f('id'), f('date'), f('sale'), f('commission'), f('status')];
    if (com < 0) throw new Error('חסרה עמודת commission');
    rows = all.slice(1).map((r, i) => ({ external_id: r[id] || `row${i}`, order_date: r[date] ? new Date(r[date]) : null, sale_amount: parseFloat(r[sale]) || 0, commission: parseFloat(r[com]) || 0, status: mapStatus(r[st]), source: 'csv_import', raw: {} }));
  }
  const n = await upsert(network_id, rows);
  await log('analytics', 'csv_import', `יובאו ${n} שורות עמלה מ-${network_id}`, {}, 'audit');
  return { imported: n };
}

export async function summary({ days = 7 } = {}) {
  const byStatus = await many(`SELECT status, currency, coalesce(sum(commission),0)::numeric total, count(*)::int n FROM commissions
                               WHERE order_date > now() - ($1 || ' days')::interval OR (order_date IS NULL AND imported_at > now() - ($1 || ' days')::interval)
                               GROUP BY 1,2`, [String(days)]);
  const allTime = await many(`SELECT status, currency, coalesce(sum(commission),0)::numeric total, count(*)::int n FROM commissions GROUP BY 1,2`);
  const payouts = await many(`SELECT * FROM payouts ORDER BY paid_at DESC NULLS LAST LIMIT 50`);
  const byNetwork = await many(`SELECT network_id, status, coalesce(sum(commission),0)::numeric total FROM commissions GROUP BY 1,2 ORDER BY 1`);
  return { periodDays: days, period: byStatus, allTime, byNetwork, payouts, note: 'כל הסכומים מגיעים מדיווחי רשתות האפיליאייט (API או דוח CSV רשמי). אין כאן הערכות או סימולציות.' };
}

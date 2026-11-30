// Autonomous Viral Campaign Engine + automation rules + performance analysis.
import { q, one, many, getSetting } from '../db.js';
import { log, notify, assertRunning } from '../lib/core.js';
import { scoreProduct } from './discovery.js';
import { bestLinkForProduct, checkLink } from './links.js';
import { createAdsForProduct, rerunQa } from './studio.js';

// Steps 1-11 of the workflow; publishing (12) happens from the scheduler after confirmation.
export async function runCampaign(productId, { lang = 'en', platforms = ['tiktok', 'instagram', 'youtube'] } = {}) {
  await assertRunning();
  const steps = [];
  const step = async (name, fn) => { try { const r = await fn(); steps.push({ name, ok: true, r }); return r; } catch (e) { steps.push({ name, ok: false, error: e.message }); throw Object.assign(e, { steps }); } };
  const p = await one('SELECT * FROM products WHERE id=$1', [productId]);
  if (!p) throw new Error('מוצר לא נמצא');
  if (p.specs?.is_product_type) throw new Error('זהו סוג מוצר מגילוי מגמות, לא מוצר ספציפי. קשר אותו לרישום אמיתי של מוכר (שם, מחיר, עמלה, קישור אפיליאייט) לפני יצירת קמפיין.');
  const score = await step('evaluate', () => scoreProduct(productId));
  const net = await step('affiliate_availability', async () => {
    const n = await one('SELECT * FROM affiliate_networks WHERE id=$1', [p.network_id]);
    if (!n || !['approved', 'active_under_review'].includes(n.status)) throw new Error(`החשבון בתוכנית האפיליאייט (${n?.name || 'לא הוגדרה'}) לא פעיל`);
    return n.name;
  });
  const link = await step('verify_link', async () => {
    let l = await bestLinkForProduct(productId);
    if (!l) {
      const cand = await one(`SELECT * FROM affiliate_links WHERE product_id=$1 ORDER BY created_at DESC LIMIT 1`, [productId]);
      if (!cand) throw new Error('אין קישור אפיליאייט שלך למוצר הזה — הוסף קישור מהחשבון שלך');
      const r = await checkLink(cand.id);
      if (r.status !== 'verified') throw new Error(`הקישור לא אומת (${r.status}): ${r.problems.join('; ') || 'נדרשת בדיקת קליק ידנית'}`);
      l = await bestLinkForProduct(productId);
    }
    return l.slug;
  });
  const potential = await step('commission_potential', async () => {
    const per = p.commission_amount ?? (p.price != null && p.commission_rate != null ? p.price * p.commission_rate / 100 : null);
    return { per_sale_estimate: per, note: 'הערכה פוטנציאלית למכירה בודדת — לא הכנסה' };
  });
  const camp = await one(`INSERT INTO campaigns(product_id,name,status,platforms) VALUES ($1,$2,'draft',$3) RETURNING *`, [productId, `${p.name} — ${new Date().toISOString().slice(0, 10)}`, JSON.stringify(platforms)]);
  const ads = await step('create_ads', () => createAdsForProduct(productId, { lang, campaignId: camp.id }));
  const qa = await step('qa', async () => {
    const cs = await many(`SELECT id FROM creatives WHERE campaign_id=$1 AND kind='video'`, [camp.id]);
    let passed = 0; for (const c of cs) if ((await rerunQa(c.id)).pass) passed++;
    if (!passed) throw new Error('אף קריאייטיב לא עבר בקרת איכות');
    return { passed, total: cs.length };
  });
  await step('prepare_posts', async () => {
    const limits = (await getSetting('limits', {}));
    const l = await bestLinkForProduct(productId);
    let i = 0;
    for (const pf of platforms) {
      const c = await one(`SELECT * FROM creatives WHERE campaign_id=$1 AND platform=$2 AND kind='video' AND qa_status='passed' ORDER BY id LIMIT 1`, [camp.id, pf]);
      if (!c) continue;
      const at = new Date(Date.now() + (1 + i++ * (limits.min_hours_between_posts || 4)) * 3600000);
      await q(`INSERT INTO posts(creative_id,campaign_id,product_id,platform,link_id,status,scheduled_at,caption) VALUES ($1,$2,$3,$4,$5,'needs_confirmation',$6,$7)`, [c.id, camp.id, productId, pf, l.id, at, c.caption]);
    }
  });
  await q(`UPDATE campaigns SET status='awaiting_approval', updated_at=now() WHERE id=$1`, [camp.id]);
  await q(`UPDATE products SET status='promoting' WHERE id=$1 AND status IN ('qualified','approved','candidate')`, [productId]);
  await notify('קמפיין חדש ממתין לאישורך', `${p.name}: ${qa.passed} קריאייטיבים עברו QA. אשר בלוח "מנהל קמפיינים".`);
  await log('business_ops', 'campaign_ready', `קמפיין #${camp.id} ל-${p.name} מוכן לאישור`, { score: score.score, potential, ads });
  return { campaignId: camp.id, steps };
}

export async function approveCampaign(campaignId) {
  await q(`UPDATE campaigns SET status='approved', updated_at=now() WHERE id=$1`, [campaignId]);
  await q(`UPDATE creatives SET approved_by_user=true WHERE campaign_id=$1 AND qa_status='passed'`, [campaignId]);
  await q(`UPDATE posts SET status='scheduled' WHERE campaign_id=$1 AND status='needs_confirmation'`, [campaignId]);
  await log('business_ops', 'campaign_approved', `קמפיין #${campaignId} אושר על ידי המשתמש`, {}, 'audit');
}

// Performance: clicks per post/creative, best creative per product (for generating new variations).
export async function performance({ days = 30 } = {}) {
  return many(`SELECT po.id post_id, po.platform, po.external_url, po.status, po.metrics, c.concept, c.style, pr.name product,
      (SELECT count(*) FROM clicks k WHERE k.post_id=po.id AND NOT k.is_bot)::int clicks,
      CASE WHEN (po.metrics->>'views')::numeric > 0 THEN round(100.0 * (SELECT count(*) FROM clicks k WHERE k.post_id=po.id AND NOT k.is_bot) / (po.metrics->>'views')::numeric, 2) END ctr_pct
    FROM posts po LEFT JOIN creatives c ON c.id=po.creative_id LEFT JOIN products pr ON pr.id=po.product_id
    WHERE po.published_at > now() - ($1 || ' days')::interval ORDER BY clicks DESC`, [String(days)]);
}

// Automation rules — e.g. pause products that don't generate clicks.
export async function applyRules() {
  const rules = await many(`SELECT * FROM automation_rules WHERE enabled`);
  const actions = [];
  for (const r of rules) {
    if (r.rule.when === 'product_clicks_14d_lt') {
      const rows = await many(`SELECT p.id, p.name, count(DISTINCT po.id)::int posts,
          (SELECT count(*) FROM clicks k JOIN affiliate_links l ON l.id=k.link_id WHERE l.product_id=p.id AND NOT k.is_bot AND k.created_at > now()-interval '14 days')::int clicks
        FROM products p JOIN posts po ON po.product_id=p.id AND po.status='published' AND po.published_at > now()-interval '14 days'
        WHERE p.status='promoting' GROUP BY p.id HAVING count(DISTINCT po.id) >= $1`, [r.rule.min_posts || 4]);
      for (const x of rows.filter(x => x.clicks < r.rule.value)) {
        await q(`UPDATE products SET status='paused' WHERE id=$1`, [x.id]);
        await q(`UPDATE posts SET status='cancelled', last_error='paused by rule' WHERE product_id=$1 AND status IN ('scheduled','needs_confirmation')`, [x.id]);
        actions.push(`הושהה: ${x.name} (${x.clicks} קליקים מ-${x.posts} פוסטים)`);
      }
    }
  }
  if (actions.length) { await log('business_ops', 'rules_applied', actions.join(' · ')); await notify('כללי אוטומציה הופעלו', actions.join('\n')); }
  return actions;
}

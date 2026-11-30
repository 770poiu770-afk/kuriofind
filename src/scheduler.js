// In-process scheduler. Every tick checks the emergency stop first.
import { q, one, many, getSetting } from './db.js';
import { log, isStopped, notify } from './lib/core.js';
import { publishPost, collectMetrics, checkAccount } from './services/publishers.js';
import { checkLink } from './services/links.js';
import { syncAll } from './services/earnings.js';
import { applyRules } from './services/campaigns.js';
import { discover } from './services/discovery.js';

const TASKS = [
  { name: 'publish_due', everyMin: 1, fn: publishDue },
  { name: 'metrics', everyMin: 60, fn: collectMetrics },
  { name: 'earnings_sync', everyMin: 360, fn: syncAll },
  { name: 'link_recheck', everyMin: 720, fn: recheckLinks },
  { name: 'account_checks', everyMin: 720, fn: async () => { for (const p of ['youtube', 'instagram', 'tiktok']) await checkAccount(p); } },
  { name: 'rules', everyMin: 180, fn: applyRules },
  { name: 'discovery', everyMin: 1440, fn: () => discover({ limit: 10 }) },
];

async function publishDue() {
  const limits = await getSetting('limits', {});
  const due = await many(`SELECT p.* FROM posts p JOIN campaigns c ON c.id=p.campaign_id WHERE p.status='scheduled' AND p.scheduled_at <= now() AND c.status IN ('approved','running') ORDER BY p.scheduled_at LIMIT 5`);
  for (const p of due) {
    const today = await one(`SELECT count(*)::int n, max(published_at) last FROM posts WHERE platform=$1 AND status IN ('published','published_private','publishing') AND published_at > now() - interval '24 hours'`, [p.platform]);
    if (today.n >= (limits.max_posts_per_day_per_platform || 2) || (today.last && Date.now() - new Date(today.last) < (limits.min_hours_between_posts || 4) * 3600000)) {
      await q(`UPDATE posts SET scheduled_at = now() + interval '1 hour' WHERE id=$1`, [p.id]);
      continue; // campaign limits: defer, never spam
    }
    await publishPost(p.id);
  }
  return { due: due.length };
}

async function recheckLinks() {
  const links = await many(`SELECT id FROM affiliate_links WHERE status IN ('verified','unverified') AND (last_checked IS NULL OR last_checked < now() - interval '24 hours') LIMIT 50`);
  for (const l of links) await checkLink(l.id).catch(e => log('affiliate_network', 'recheck_failed', e.message, {}, 'warn'));
  return { checked: links.length };
}

const lastRun = {};
let running = false;
export function startScheduler() {
  if (process.env.DISABLE_SCHEDULER === '1') return;
  setInterval(async () => {
    if (running) return; running = true;
    try {
      if (await isStopped()) return;
      for (const t of TASKS) {
        if (lastRun[t.name] && Date.now() - lastRun[t.name] < t.everyMin * 60000) continue;
        lastRun[t.name] = Date.now();
        try { await t.fn(); } catch (e) { await log('scheduler', 'task_failed', `${t.name}: ${e.message}`, {}, 'error'); await notify(`משימה מתוזמנת נכשלה: ${t.name}`, e.message, 'error'); }
      }
    } finally { running = false; }
  }, 60000);
  // Don't run heavy tasks immediately at boot; stagger.
  for (const t of TASKS) lastRun[t.name] = Date.now() - t.everyMin * 60000 + 5 * 60000;
  lastRun.publish_due = 0;
}

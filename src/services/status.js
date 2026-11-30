// Integration Status Report — every integration gets exactly one of five honest states.
import fs from 'node:fs';
import { many, one, getSetting } from '../db.js';
import { getSecret } from '../lib/core.js';
import { MEDIA_DIR } from './studio.js';

const S = { verified: 'עובד ומאומת', connected_untested: 'מחובר אך לא נבדק במלואו', awaiting_approval: 'ממתין לאישור חיצוני', requires_action: 'דורש פעולה שלך', unavailable: 'לא זמין' };

export async function integrationReport() {
  const last = Object.fromEntries((await many(`SELECT DISTINCT ON (integration) integration, status, detail, evidence, checked_at FROM integration_checks ORDER BY integration, checked_at DESC`)).map(r => [r.integration, r]));
  const nets = Object.fromEntries((await many('SELECT * FROM affiliate_networks')).map(n => [n.id, n]));
  const acc = Object.fromEntries((await many('SELECT * FROM social_accounts')).map(a => [a.platform, a]));
  const has = async n => !!(await one('SELECT 1 FROM secrets WHERE name=$1', [n]));
  const verifiedLinks = (await one(`SELECT count(*)::int n FROM affiliate_links WHERE status='verified'`)).n;
  const realClicks = (await one(`SELECT count(*)::int n FROM clicks WHERE NOT is_bot`)).n;
  const videos = (await one(`SELECT count(*)::int n FROM creatives WHERE kind='video'`)).n;
  const pub = async p => one(`SELECT * FROM posts WHERE platform=$1 AND status='published' AND visibility_verified ORDER BY published_at DESC LIMIT 1`, [p]);
  const items = [];
  const add = (group, key, label, status, detail, action) => items.push({ group, key, label, status, statusHe: S[status], detail, action, lastCheck: last[key]?.checked_at || null });

  // Infrastructure
  add('תשתית', 'database', 'מסד נתונים Postgres', 'verified', 'מיגרציות רצו בהצלחה בעליית השרת');
  let ffm = false; try { ffm = fs.existsSync(MEDIA_DIR); } catch {}
  add('תשתית', 'video_render', 'רינדור וידאו (ffmpeg)', videos ? 'verified' : 'connected_untested', videos ? `${videos} סרטונים רונדרו בפועל` : 'מותקן, טרם רונדר סרטון בשרת');
  add('תשתית', 'media_storage', 'אחסון מדיה (Volume)', process.env.MEDIA_DIR ? 'verified' : 'requires_action', process.env.MEDIA_DIR ? `נשמר ב-${process.env.MEDIA_DIR}` : 'אין Volume קבוע — קבצים יימחקו בפריסה מחדש');

  // AI providers
  add('AI', 'claude', 'Claude (קופי + הבנת פקודות חופשיות)', last.claude?.status || (await has('anthropic_api_key') ? 'connected_untested' : 'requires_action'), (await has('anthropic_api_key')) ? (last.claude?.detail || 'מפתח הוזן') : 'בלי מפתח: קופי מבוסס עובדות בתבניות + פקודות בעברית לפי דפוסים (עובד)', 'הזן מפתח API של Anthropic בהגדרות → אבטחה');
  add('AI', 'tts', 'קריינות AI (OpenAI TTS)', last.tts?.status || (await has('openai_api_key') ? 'connected_untested' : 'requires_action'), (await has('openai_api_key')) ? 'מפתח הוזן' : 'בלי מפתח: סרטונים עם מוזיקה מקורית וכתוביות, בלי קריינות', 'הזן מפתח OpenAI (עלות משוערת: סנטים בודדים לסרטון)');
  add('AI', 'ai_video', 'וידאו גנרטיבי (fal.ai / Kling וכד\')', 'unavailable', 'לא מומש בגרסה זו: דורש תמונות מוצר עם זכויות שימוש + תקציב (~$0.3–1 לשנייה). כרגע: מנוע מושן גרפיקס מקורי', null);

  // Trend sources
  add('מקורות מגמה', 'wikipedia', 'Wikipedia Pageviews API', last.wikipedia?.status || 'connected_untested', last.wikipedia?.detail || 'API ציבורי רשמי, ללא מפתח');
  add('מקורות מגמה', 'hackernews', 'Hacker News (Algolia) API', last.hackernews?.status || 'connected_untested', last.hackernews?.detail || 'API ציבורי רשמי, ללא מפתח');
  add('מקורות מגמה', 'youtube_data', 'YouTube Data API (מחקר מגמות)', (await has('youtube_api_key')) ? (last.youtube_data?.status || 'connected_untested') : 'requires_action', 'מפתח API חינמי מ-Google Cloud', 'צור API key ב-Google Cloud והזן בהגדרות');
  add('מקורות מגמה', 'reddit', 'Reddit API', (await has('reddit_app')) ? 'connected_untested' : 'requires_action', 'דורש אפליקציית Reddit שלך (שימוש מסחרי כפוף לתנאי Reddit)', 'אופציונלי');
  add('מקורות מגמה', 'google_trends', 'Google Trends', 'unavailable', 'אין API ציבורי רשמי פתוח; לא נעשה scraping');

  // Affiliate networks
  for (const n of Object.values(nets)) {
    const st = ['approved', 'active_under_review'].includes(n.status) ? (verifiedLinks ? 'verified' : 'connected_untested') : ['applied', 'pending_approval'].includes(n.status) ? 'awaiting_approval' : n.status === 'rejected' ? 'unavailable' : 'requires_action';
    add('רשתות שותפים', `net_${n.id}`, n.name, st, { not_applied: 'לא נרשמת עדיין', applied: 'נשלחה בקשה', pending_approval: 'ממתין לאישור', active_under_review: 'פעיל — בבדיקה סופית', approved: 'מאושר סופית', rejected: 'נדחה', suspended: 'מושעה' }[n.status] + (n.tracking_tag ? ` · Tracking ID: ${n.tracking_tag}` : ''), st === 'requires_action' ? 'הירשם לפי המדריך בעמוד "רשתות שותפים"' : null);
  }
  add('רשתות שותפים', 'links', 'קישורי אפיליאייט מאומתים', verifiedLinks ? 'verified' : 'requires_action', `${verifiedLinks} קישורים עברו בדיקה`);
  add('רשתות שותפים', 'click_tracking', 'מעקב קליקים (/go)', realClicks ? 'verified' : 'connected_untested', realClicks ? `${realClicks} קליקים אמיתיים נרשמו` : 'פעיל; טרם נרשם קליק אמיתי');
  for (const k of ['awin_reporting', 'impact_reporting', 'cj_reporting']) add('דיווח עמלות', k, k.replace('_reporting', '') + ' — API דיווח', last[k]?.status || 'requires_action', last[k]?.detail || 'יתאפשר אחרי אישור בתוכנית + טוקן API');
  add('דיווח עמלות', 'amazon_reporting', 'Amazon — ייבוא דוח רווחים (CSV)', (await one(`SELECT 1 FROM commissions WHERE network_id='amazon_us' LIMIT 1`)) ? 'verified' : 'requires_action', 'לאמזון אין API דיווח לחשבונות חדשים; מורידים דוח מ-Associates Central ומעלים');

  // Social
  for (const p of ['tiktok', 'instagram', 'youtube']) {
    const a = acc[p] || {}; const lp = await pub(p);
    const appCfg = await has(`${p}_app`);
    let st, d;
    if (lp) { st = 'verified'; d = `פוסט ציבורי אומת: ${lp.external_url}`; }
    else if (a.status === 'connected') { st = a.publish_mode === 'api_private_only' ? 'awaiting_approval' : 'connected_untested'; d = last[p]?.detail || 'מחובר'; }
    else if (a.status === 'token_expired') { st = 'requires_action'; d = 'פג תוקף ההרשאה — התחבר מחדש'; }
    else { st = 'requires_action'; d = appCfg ? 'אפליקציית מפתחים הוגדרה; נדרשת התחברות OAuth' : 'חסרה אפליקציית מפתחים + חשבון מותג'; }
    add('רשתות חברתיות', p, { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube' }[p], st, d);
  }
  const stop = await getSetting('emergency_stop', false);
  return { generatedAt: new Date().toISOString(), emergencyStop: stop, items, counts: Object.fromEntries(Object.keys(S).map(k => [k, items.filter(i => i.status === k).length])) };
}

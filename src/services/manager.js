// Central AI Manager: understands Hebrew (and English) commands and dispatches to specialized agents.
import { q, one, many, setSetting } from '../db.js';
import { log, http, getSecret } from '../lib/core.js';
import { discover, topProducts } from './discovery.js';
import { createAdsForProduct } from './studio.js';
import { runCampaign, applyRules, performance } from './campaigns.js';
import { summary } from './earnings.js';
import { publishPost } from './publishers.js';

export const AGENTS = {
  product_research: 'סוכן מחקר מוצרים', viral_trend: 'סוכן מגמות ויראליות', affiliate_network: 'סוכן רשתות שותפים',
  creative_director: 'סוכן קריאייטיב', video_production: 'סוכן הפקת וידאו', social_publishing: 'סוכן פרסום ברשתות',
  analytics: 'סוכן אנליטיקה', qa: 'סוכן בקרת איכות', business_ops: 'סוכן תפעול עסקי', manager: 'המנהל הראשי', security: 'אבטחה', scheduler: 'מתזמן',
};

const num = (s, d) => { const m = String(s).match(/\d+/); return m ? parseInt(m[0], 10) : d; };
const HEB_NUM = { 'אחד': 1, 'שניים': 2, 'שתיים': 2, 'שלושה': 3, 'שלוש': 3, 'ארבעה': 4, 'חמישה': 5, 'חמש': 5, 'עשרה': 10, 'עשר': 10, 'עשרים': 20 };
const parseN = (s, d) => { for (const [w, n] of Object.entries(HEB_NUM)) if (s.includes(w)) return n; return num(s, d); };

// Intent table — ordered; first match wins. Pure (unit-tested).
export function parseCommand(text) {
  const t = text.trim().toLowerCase();
  if (/(עצירת חירום|עצור הכל|emergency stop|stop everything)/.test(t)) return { intent: 'emergency_stop' };
  if (/(בטל עצירה|המשך פעולה|resume)/.test(t)) return { intent: 'resume' };
  if (/(כמה|how much).*(הרווחתי|הרווחנו|earn|made)/.test(t)) return { intent: 'earnings', days: /(חודש|month)/.test(t) ? 30 : /(היום|today)/.test(t) ? 1 : 7 };
  if (/(עמלה|עמלות|commission).*(מעל|גבוה|above|over|>)/.test(t)) return { intent: 'commission_filter', min: num(t.replace(/^[^\d]*?(מעל|above|over|>)/, ''), 10) };
  if (/(נתח|ניתוח|analy[sz]e|which).*(סרטונים|וידאו|videos|posts|פוסטים).*(קליק|click)/.test(t)) return { intent: 'analyze_clicks' };
  if (/(עצור|הפסק|stop).*(לא מצליח|לא מתפקד|לא עובד|not perform|underperform)/.test(t)) return { intent: 'stop_underperformers' };
  if (/(פרסם|publish).*(היום|today|מאושר|approved)/.test(t)) return { intent: 'publish_today' };
  if (/(קמפיין|campaign)/.test(t) && /(צור|תיצור|חדש|create|new)/.test(t)) return { intent: 'new_campaign', productId: (t.match(/#(\d+)/) || t.match(/(?:מוצר|product)\s*(\d+)/) || [])[1] ? +((t.match(/#(\d+)/) || t.match(/(?:מוצר|product)\s*(\d+)/))[1]) : null };
  if (/(צור|תיצור|הכן|create|make).*(פרסומ|מודעו|ads|advert|סרטונ|videos)/.test(t)) return { intent: 'create_ads', n: parseN(t, 5) };
  if (/(מצא|תמצא|חפש|find|discover).*(מוצר|products)/.test(t) || /(מוצרים|products).*(ויראלי|טרנד|trend|viral)/.test(t)) {
    const region = /(ארה"ב|ארהב|אמריקה|united states|usa|\bus\b)/.test(t) ? 'US' : 'GLOBAL';
    const cats = { gadgets: /(גאדג|gadget|טכנולוג|tech)/, smart_home: /(בית חכם|smart home)/, kitchen: /(מטבח|kitchen)/, beauty: /(טיפוח|יופי|beauty)/, travel: /(טיול|נסיע|travel)/ };
    const category = Object.entries(cats).find(([, re]) => re.test(t))?.[0];
    return { intent: 'discover', n: parseN(t, 20), region, category };
  }
  if (/(סטטוס|מצב|status|דוח אינטגרציות)/.test(t)) return { intent: 'status' };
  return { intent: 'unknown' };
}

async function llmParse(text) {
  const key = await getSecret('anthropic_api_key');
  if (!key) return null;
  const r = await http('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, json: {
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 300,
    system: 'Map the user command (Hebrew or English) for an affiliate media business dashboard to ONE intent. Reply JSON only: {"intent": one of [discover, create_ads, publish_today, commission_filter, stop_underperformers, earnings, new_campaign, analyze_clicks, status, emergency_stop, resume, unknown], "n": int?, "min": number?, "days": int?, "productId": int?, "region": "US"|"GLOBAL"?, "category": string?}',
    messages: [{ role: 'user', content: text }] } });
  const s = r.content.map(c => c.text || '').join('');
  return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1));
}

export async function execute(text) {
  let cmd = parseCommand(text);
  if (cmd.intent === 'unknown') { try { cmd = (await llmParse(text)) || cmd; } catch { /* keep unknown */ } }
  await log('manager', 'command', `פקודה: "${text}" → ${cmd.intent}`, cmd, 'audit');
  switch (cmd.intent) {
    case 'emergency_stop':
      await setSetting('emergency_stop', true);
      await q(`UPDATE jobs SET status='cancelled' WHERE status='queued'`);
      await log('security', 'emergency_stop', 'עצירת חירום הופעלה', {}, 'audit');
      return { reply: '⛔ עצירת חירום הופעלה. כל הפרסומים והסוכנים מושהים עד שתבטל.' };
    case 'resume':
      await setSetting('emergency_stop', false);
      await log('security', 'resume', 'עצירת החירום בוטלה', {}, 'audit');
      return { reply: '▶️ המערכת חזרה לפעול.' };
    case 'discover': {
      const r = await discover({ limit: cmd.n || 20, category: cmd.category, region: cmd.region });
      return { reply: `סרקתי ${r.scanned} סוגי מוצרים במקורות מורשים והוספתי ${r.added} מועמדים חדשים. אלה המובילים לפי ציון ויראליות (כולל רמת ביטחון):`, table: r.top.map(x => ({ 'מוצר': x.term, 'קטגוריה': x.category, 'ציון': x.score, 'ביטחון': x.confidence + '%', 'מקורות': x.sources })),
        note: cmd.region === 'US' ? 'אותות המגמה (Wikipedia באנגלית, Hacker News, YouTube) מוטים לקהל דובר אנגלית/ארה"ב. Google Trends לא מחובר כי אין לו API רשמי פתוח.' : undefined };
    }
    case 'create_ads': {
      const prods = (await many(`SELECT p.id, p.name FROM products p WHERE NOT coalesce((p.specs->>'is_product_type')::boolean,false) AND p.status NOT IN ('rejected','paused','unavailable') ORDER BY p.viral_score DESC NULLS LAST LIMIT $1`, [cmd.n || 5]));
      if (!prods.length) return { reply: 'אין עדיין מוצרים ספציפיים (עם מוכר, מחיר וקישור) במאגר. מוצרים מהגילוי הם "סוגי מוצרים" — צריך לקשר כל אחד לרישום אמיתי במאגר המוצרים.' };
      const done = [];
      for (const p of prods) { const r = await createAdsForProduct(p.id); done.push({ 'מוצר': p.name, 'קונספטים': r.concepts, 'קישור מאומת': r.hasVerifiedLink ? 'כן' : 'לא — לא ניתן לפרסם' }); }
      return { reply: `יצרתי פרסומות ל-${done.length} מוצרים. הכל נמצא בספריית הווידאו והתמונות.`, table: done };
    }
    case 'publish_today': {
      const posts = await many(`SELECT p.id FROM posts p JOIN campaigns c ON c.id=p.campaign_id WHERE c.status IN ('approved','running') AND p.status='scheduled' AND p.scheduled_at < date_trunc('day', now()) + interval '1 day'`);
      const out = [];
      for (const p of posts) out.push({ 'פוסט': p.id, ...(await publishPost(p.id)) });
      return { reply: posts.length ? `ניסיתי לפרסם ${posts.length} פוסטים מאושרים להיום:` : 'אין פוסטים מאושרים שמתוזמנים להיום.', table: out.map(o => ({ 'פוסט': o['פוסט'], 'סטטוס': o.status, 'כתובת': o.external_url || '', 'שגיאה': o.error || '' })) };
    }
    case 'commission_filter': {
      const rows = await topProducts({ limit: 50, minCommission: cmd.min });
      return { reply: `מוצרים עם עמלה של ${cmd.min}% ומעלה:`, table: rows.map(p => ({ 'מוצר': p.name, 'עמלה': p.commission_rate + '%', 'מחיר': p.price, 'רשת': p.network_name, 'ציון': p.viral_score })) };
    }
    case 'stop_underperformers': {
      const a = await applyRules();
      return { reply: a.length ? 'הפעלתי את כללי הביצועים:' : 'אין כרגע מוצרים שעונים לקריטריון (לפחות 4 פוסטים ב-14 יום עם פחות מ-5 קליקים).', list: a };
    }
    case 'earnings': {
      const s = await summary({ days: cmd.days || 7 });
      const t = s.period.map(r => ({ 'סטטוס': { pending: 'ממתין', approved: 'מאושר', rejected: 'נדחה', paid: 'שולם' }[r.status], 'סכום': `${(+r.total).toFixed(2)} ${r.currency}`, 'עסקאות': r.n }));
      return { reply: t.length ? `עמלות ב-${s.periodDays} הימים האחרונים (מדווחות על ידי הרשתות בלבד):` : `אין עמלות מדווחות ב-${s.periodDays} הימים האחרונים. (לא מוצגות הערכות.)`, table: t };
    }
    case 'new_campaign': {
      if (!cmd.productId) return { reply: 'לאיזה מוצר? כתוב למשל: "צור קמפיין חדש למוצר #12".' };
      try { const r = await runCampaign(cmd.productId); return { reply: `קמפיין #${r.campaignId} מוכן וממתין לאישורך במנהל הקמפיינים.`, list: r.steps.map(s => `${s.ok ? '✓' : '✗'} ${s.name}`) }; }
      catch (e) { return { reply: `לא ניתן ליצור קמפיין: ${e.message}`, list: (e.steps || []).map(s => `${s.ok ? '✓' : '✗'} ${s.name}${s.error ? ' — ' + s.error : ''}`) }; }
    }
    case 'analyze_clicks': {
      const rows = await performance({ days: 30 });
      return { reply: rows.length ? 'הסרטונים לפי קליקים אמיתיים (ללא בוטים) ב-30 יום:' : 'עדיין אין פוסטים שפורסמו — אין נתוני קליקים.', table: rows.slice(0, 15).map(r => ({ 'פוסט': r.post_id, 'פלטפורמה': r.platform, 'מוצר': r.product, 'קונספט': r.concept, 'קליקים': r.clicks, 'צפיות': r.metrics?.views ?? '—', 'CTR': r.ctr_pct != null ? r.ctr_pct + '%' : '—' })) };
    }
    case 'status': {
      const rows = await many(`SELECT DISTINCT ON (integration) integration, status, detail, checked_at FROM integration_checks ORDER BY integration, checked_at DESC`);
      return { reply: 'סטטוס האינטגרציות:', table: rows.map(r => ({ 'אינטגרציה': r.integration, 'סטטוס': r.status, 'פירוט': r.detail })) };
    }
    default:
      return { reply: 'לא הבנתי את הפקודה. דוגמאות: "מצא 20 מוצרים ויראליים חדשים", "צור פרסומות ל-5 המוצרים הטובים ביותר", "כמה הרווחתי השבוע?", "מצא מוצרים עם עמלה מעל 10%".' };
  }
}

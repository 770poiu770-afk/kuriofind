// Social publishing through OFFICIAL APIs only: YouTube Data API v3, Instagram API (Instagram Login),
// TikTok Content Posting API. Plus an approved manual upload workflow with public-visibility verification.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { q, one, many, getSetting } from '../db.js';
import { http, HttpError, log, notify, getSecret, setSecret, assertRunning, publicBaseUrl, recordIntegration } from '../lib/core.js';
import { MEDIA_DIR } from './studio.js';

const cb = platform => `${publicBaseUrl()}/oauth/${platform}/callback`;
const mediaFile = rel => path.join(MEDIA_DIR, rel.replace(/^\/media\//, ''));

// ---------------- OAuth ----------------
export async function authUrl(platform) {
  const app = await getSecret(`${platform}_app`, { json: true });
  if (!app?.client_id) throw new Error(`חסרים פרטי אפליקציית מפתחים של ${platform} (הגדרות → אבטחה)`);
  const state = crypto.randomBytes(16).toString('hex');
  await q('INSERT INTO oauth_states(state,platform) VALUES ($1,$2)', [state, platform]);
  if (platform === 'youtube') return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: app.client_id, redirect_uri: cb('youtube'), response_type: 'code', access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly' })}`;
  if (platform === 'instagram') return `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ client_id: app.client_id, redirect_uri: cb('instagram'), response_type: 'code', state, scope: 'instagram_business_basic,instagram_business_content_publish' })}`;
  if (platform === 'tiktok') return `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: app.client_id, redirect_uri: cb('tiktok'), response_type: 'code', state, scope: 'user.info.basic,video.publish,video.list' })}`;
  throw new Error('unknown platform');
}

const form = o => new URLSearchParams(o).toString();
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

export async function handleCallback(platform, { code, state, error }) {
  if (error) throw new Error(`המשתמש/הפלטפורמה דחו את ההרשאה: ${error}`);
  const st = await one('DELETE FROM oauth_states WHERE state=$1 AND platform=$2 AND created_at > now() - interval \'15 minutes\' RETURNING *', [state, platform]);
  if (!st) throw new Error('state לא תקין או שפג תוקפו — נסה להתחבר שוב');
  const app = await getSecret(`${platform}_app`, { json: true });
  let tok;
  if (platform === 'youtube') {
    const t = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: FORM, body: form({ code, client_id: app.client_id, client_secret: app.client_secret, redirect_uri: cb('youtube'), grant_type: 'authorization_code' }) });
    tok = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + t.expires_in * 1000, scope: t.scope };
  } else if (platform === 'instagram') {
    const s = await http('https://api.instagram.com/oauth/access_token', { method: 'POST', headers: FORM, body: form({ client_id: app.client_id, client_secret: app.client_secret, grant_type: 'authorization_code', redirect_uri: cb('instagram'), code }) });
    const l = await http(`https://graph.instagram.com/access_token?${form({ grant_type: 'ig_exchange_token', client_secret: app.client_secret, access_token: s.access_token })}`);
    tok = { access_token: l.access_token, expires_at: Date.now() + (l.expires_in || 5184000) * 1000, user_id: String(s.user_id), scope: (s.permissions || []).join(',') };
  } else if (platform === 'tiktok') {
    const t = await http('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: FORM, body: form({ client_key: app.client_id, client_secret: app.client_secret, code, grant_type: 'authorization_code', redirect_uri: cb('tiktok') }) });
    if (t.error) throw new Error(`TikTok: ${t.error_description || t.error}`);
    tok = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + t.expires_in * 1000, refresh_expires_at: Date.now() + t.refresh_expires_in * 1000, open_id: t.open_id, scope: t.scope };
  }
  await setSecret(`${platform}_token`, JSON.stringify(tok));
  await q(`UPDATE social_accounts SET status='connected', token_expires_at=to_timestamp($2/1000.0), scopes=$3, last_error=NULL, last_checked=now() WHERE platform=$1`, [platform, tok.expires_at, JSON.stringify(String(tok.scope || '').split(/[ ,]+/).filter(Boolean))]);
  await log('social_publishing', 'oauth_connected', `חשבון ${platform} חובר דרך OAuth רשמי`, {}, 'audit');
  await checkAccount(platform);
}

async function token(platform) {
  let tok = await getSecret(`${platform}_token`, { json: true });
  if (!tok) { const e = new Error(`${platform} לא מחובר`); e.code = 'NOT_CONNECTED'; throw e; }
  if (tok.expires_at - Date.now() > 5 * 60000) return tok;
  const app = await getSecret(`${platform}_app`, { json: true });
  try {
    if (platform === 'youtube') {
      const t = await http('https://oauth2.googleapis.com/token', { method: 'POST', headers: FORM, body: form({ client_id: app.client_id, client_secret: app.client_secret, refresh_token: tok.refresh_token, grant_type: 'refresh_token' }) });
      tok = { ...tok, access_token: t.access_token, expires_at: Date.now() + t.expires_in * 1000 };
    } else if (platform === 'instagram') {
      if (tok.expires_at < Date.now()) throw new Error('expired');
      const t = await http(`https://graph.instagram.com/refresh_access_token?${form({ grant_type: 'ig_refresh_token', access_token: tok.access_token })}`);
      tok = { ...tok, access_token: t.access_token, expires_at: Date.now() + t.expires_in * 1000 };
    } else if (platform === 'tiktok') {
      const t = await http('https://open.tiktokapis.com/v2/oauth/token/', { method: 'POST', headers: FORM, body: form({ client_key: app.client_id, client_secret: app.client_secret, grant_type: 'refresh_token', refresh_token: tok.refresh_token }) });
      if (t.error) throw new Error(t.error_description || t.error);
      tok = { ...tok, access_token: t.access_token, refresh_token: t.refresh_token || tok.refresh_token, expires_at: Date.now() + t.expires_in * 1000 };
    }
    await setSecret(`${platform}_token`, JSON.stringify(tok));
    await q('UPDATE social_accounts SET token_expires_at=to_timestamp($2/1000.0), status=\'connected\' WHERE platform=$1', [platform, tok.expires_at]);
    await log('social_publishing', 'token_refreshed', `טוקן ${platform} חודש`);
    return tok;
  } catch (e) {
    await q(`UPDATE social_accounts SET status='token_expired', last_error=$2 WHERE platform=$1`, [platform, e.message]);
    await notify(`נדרש חיבור מחדש ל-${platform}`, 'פג תוקף ההרשאה ולא ניתן היה לחדש אותה. היכנס ל"חשבונות רשתות" ולחץ "חבר מחדש".', 'error');
    const err = new Error(`פג תוקף הטוקן של ${platform}: ${e.message}`); err.code = 'TOKEN_EXPIRED'; throw err;
  }
}

// ---------------- Account checks (feeds the integration status report) ----------------
export async function checkAccount(platform) {
  try {
    const tok = await token(platform);
    if (platform === 'youtube') {
      const r = await http('https://www.googleapis.com/youtube/v3/channels?part=snippet,status&mine=true', { headers: { authorization: `Bearer ${tok.access_token}` } });
      const ch = r.items?.[0];
      if (!ch) throw new Error('לא נמצא ערוץ YouTube בחשבון המחובר');
      await q(`UPDATE social_accounts SET status='connected', handle=$2, display_name=$3, external_id=$4, last_checked=now(), last_error=NULL WHERE platform='youtube'`, [ch.snippet.customUrl, ch.snippet.title, ch.id]);
      const audited = (await getSetting('youtube_api_audited', false)) === true;
      await q(`UPDATE social_accounts SET publish_mode=$1 WHERE platform='youtube'`, [audited ? 'api_public' : 'api_private_only']);
      await recordIntegration('youtube', audited ? 'connected_untested' : 'awaiting_approval', audited ? 'מחובר; ממתין לבדיקת העלאה' : 'מחובר. העלאות דרך API ננעלות כפרטיות עד שפרויקט ה-API יעבור ביקורת של YouTube', { channel: ch.snippet.title });
    } else if (platform === 'instagram') {
      const r = await http(`https://graph.instagram.com/v23.0/me?fields=user_id,username,account_type,name&access_token=${tok.access_token}`);
      await q(`UPDATE social_accounts SET status='connected', handle=$1, display_name=$2, external_id=$3, publish_mode='api_public', last_checked=now(), last_error=NULL, meta=$4 WHERE platform='instagram'`, [r.username, r.name, String(r.user_id), JSON.stringify({ account_type: r.account_type })]);
      await recordIntegration('instagram', 'connected_untested', `מחובר כ-@${r.username} (${r.account_type})`, {});
    } else if (platform === 'tiktok') {
      const u = await http('https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username', { headers: { authorization: `Bearer ${tok.access_token}` } });
      const ci = await http('https://open.tiktokapis.com/v2/post/publish/creator_info/query/', { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}` }, json: {} });
      const opts = ci.data?.privacy_level_options || [];
      const audited = (await getSetting('tiktok_api_audited', false)) === true;
      await q(`UPDATE social_accounts SET status='connected', handle=$1, display_name=$2, external_id=$3, publish_mode=$4, last_checked=now(), last_error=NULL, meta=$5 WHERE platform='tiktok'`, [u.data?.user?.username, u.data?.user?.display_name, u.data?.user?.open_id, audited ? 'api_public' : 'api_private_only', JSON.stringify({ privacy_level_options: opts, max_video_post_duration_sec: ci.data?.max_video_post_duration_sec })]);
      await recordIntegration('tiktok', audited ? 'connected_untested' : 'awaiting_approval', audited ? 'מחובר' : 'מחובר. עד שאפליקציית המפתחים תעבור Audit של TikTok, פרסום דרך API אפשרי רק כ-SELF_ONLY (פרטי) ובחשבון פרטי', { options: opts });
    }
    return { ok: true };
  } catch (e) {
    if (e.code === 'NOT_CONNECTED') { await recordIntegration(platform, 'requires_action', 'החשבון לא מחובר — נדרשת התחברות OAuth'); return { ok: false, error: e.message }; }
    await q(`UPDATE social_accounts SET status=CASE WHEN $2 THEN 'token_expired' ELSE 'error' END, last_error=$3, last_checked=now() WHERE platform=$1`, [platform, e.code === 'TOKEN_EXPIRED', e.message]);
    await recordIntegration(platform, 'requires_action', e.message);
    return { ok: false, error: e.message };
  }
}

// ---------------- Publishers ----------------
async function publishYouTube(post, creative) {
  const tok = await token('youtube');
  const file = mediaFile(creative.file_path); const size = fs.statSync(file).size;
  const title = (creative.providers?.title || creative.hook || 'Kuriofind').slice(0, 100);
  const meta = { snippet: { title, description: post.caption, categoryId: '26', tags: ['kuriofind', 'shorts'] }, status: { privacyStatus: 'public', selfDeclaredMadeForKids: false, containsSyntheticMedia: true } };
  const init = await http('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', { method: 'POST', raw: true, headers: { authorization: `Bearer ${tok.access_token}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-length': String(size), 'x-upload-content-type': 'video/mp4' }, body: JSON.stringify(meta) });
  if (!init.ok) throw new HttpError(init.status, await init.text(), 'https://www.googleapis.com');
  const loc = init.headers.get('location');
  const up = await http(loc, { method: 'PUT', raw: true, timeout: 600000, retries: 0, headers: { 'content-type': 'video/mp4', 'content-length': String(size) }, body: fs.readFileSync(file) });
  const v = await up.json();
  if (!up.ok) throw new HttpError(up.status, v, loc);
  const st = await http(`https://www.googleapis.com/youtube/v3/videos?part=status&id=${v.id}`, { headers: { authorization: `Bearer ${tok.access_token}` } });
  const privacy = st.items?.[0]?.status?.privacyStatus;
  return { external_id: v.id, external_url: `https://youtube.com/shorts/${v.id}`, private: privacy !== 'public', note: privacy !== 'public' ? 'YouTube נעל את הסרטון כפרטי (פרויקט API לא מאומת)' : null };
}

async function publishInstagram(post, creative) {
  const tok = await token('instagram');
  const acc = await one(`SELECT external_id FROM social_accounts WHERE platform='instagram'`);
  const videoUrl = `${publicBaseUrl()}${creative.file_path}`;
  const base = 'https://graph.instagram.com/v23.0';
  const c = await http(`${base}/${acc.external_id}/media`, { method: 'POST', headers: FORM, body: form({ media_type: 'REELS', video_url: videoUrl, caption: post.caption, share_to_feed: 'true', is_ai_generated: 'true', access_token: tok.access_token }) });
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 6000));
    const s = await http(`${base}/${c.id}?fields=status_code,status&access_token=${tok.access_token}`);
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') throw new Error(`Instagram container ${s.status_code}: ${s.status}`);
    if (i === 39) throw new Error('Instagram container processing timeout');
  }
  const p = await http(`${base}/${acc.external_id}/media_publish`, { method: 'POST', headers: FORM, body: form({ creation_id: c.id, access_token: tok.access_token }) });
  const m = await http(`${base}/${p.id}?fields=permalink&access_token=${tok.access_token}`);
  return { external_id: p.id, external_url: m.permalink, private: false };
}

async function publishTikTok(post, creative) {
  const tok = await token('tiktok');
  const acc = await one(`SELECT publish_mode, meta FROM social_accounts WHERE platform='tiktok'`);
  const opts = acc.meta?.privacy_level_options || [];
  const privacy = acc.publish_mode === 'api_public' && opts.includes('PUBLIC_TO_EVERYONE') ? 'PUBLIC_TO_EVERYONE' : 'SELF_ONLY';
  const file = mediaFile(creative.file_path); const size = fs.statSync(file).size;
  const init = await http('https://open.tiktokapis.com/v2/post/publish/video/init/', { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}` }, json: {
    post_info: { title: post.caption.slice(0, 2200), privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false, brand_content_toggle: true, brand_organic_toggle: false, is_aigc: true },
    source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 } } });
  if (init.error?.code && init.error.code !== 'ok') throw new Error(`TikTok: ${init.error.code} ${init.error.message}`);
  const up = await http(init.data.upload_url, { method: 'PUT', raw: true, retries: 0, timeout: 600000, headers: { 'content-type': 'video/mp4', 'content-length': String(size), 'content-range': `bytes 0-${size - 1}/${size}` }, body: fs.readFileSync(file) });
  if (!up.ok) throw new Error('TikTok upload HTTP ' + up.status);
  let status;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const s = await http('https://open.tiktokapis.com/v2/post/publish/status/fetch/', { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}` }, json: { publish_id: init.data.publish_id } });
    status = s.data?.status;
    if (status === 'PUBLISH_COMPLETE') { const id = s.data?.publicaly_available_post_id?.[0]; return { external_id: id ? String(id) : init.data.publish_id, external_url: id ? `https://www.tiktok.com/@kuriofind/video/${id}` : null, private: privacy !== 'PUBLIC_TO_EVERYONE', note: privacy === 'SELF_ONLY' ? 'פורסם כפרטי (אפליקציה לא עברה Audit)' : null }; }
    if (status === 'FAILED') throw new Error('TikTok publish failed: ' + (s.data?.fail_reason || ''));
  }
  throw new Error('TikTok publish status timeout (last: ' + status + ')');
}

const PUBLISHERS = { youtube: publishYouTube, instagram: publishInstagram, tiktok: publishTikTok };

// Public visibility verification — a post counts as "published" only when it is publicly reachable.
export async function verifyPublicUrl(platform, url) {
  if (!url) return { visible: false, reason: 'no url' };
  const oembed = { youtube: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, tiktok: `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}` }[platform];
  try {
    if (oembed) { const r = await http(oembed, { retries: 1 }); return { visible: true, title: r.title, author: r.author_name }; }
    if (platform === 'instagram') {
      const tok = await getSecret('instagram_token', { json: true });
      if (!tok) return { visible: null, reason: 'אין חיבור API לאינסטגרם — לא ניתן לאמת אוטומטית' };
      const posts = await http(`https://graph.instagram.com/v23.0/me/media?fields=permalink&limit=50&access_token=${tok.access_token}`);
      const norm = s => s.replace(/\/$/, '').replace(/\?.*$/, '');
      return { visible: (posts.data || []).some(p => norm(p.permalink) === norm(url)) };
    }
  } catch (e) { return { visible: false, reason: e.message }; }
  return { visible: null };
}

export async function publishPost(postId, { userConfirmed = false } = {}) {
  await assertRunning();
  const post = await one('SELECT * FROM posts WHERE id=$1', [postId]);
  if (!post || !['scheduled', 'needs_confirmation', 'failed'].includes(post.status)) throw new Error('הפוסט לא במצב שניתן לפרסם');
  const creative = await one('SELECT * FROM creatives WHERE id=$1', [post.creative_id]);
  const link = await one('SELECT * FROM affiliate_links WHERE id=$1', [post.link_id]);
  if (!link || link.status !== 'verified') { await q(`UPDATE posts SET status='cancelled', last_error='קישור אפיליאייט לא מאומת' WHERE id=$1`, [postId]); throw new Error('אין קישור אפיליאייט מאומת — הפרסום בוטל'); }
  if (creative.qa_status !== 'passed') throw new Error('הקריאייטיב לא עבר בקרת איכות');
  const requireApproval = await getSetting('require_user_approval_before_publish', true);
  const firstOnPlatform = !(await one(`SELECT 1 FROM posts WHERE platform=$1 AND status IN ('published','published_private') LIMIT 1`, [post.platform]));
  if ((requireApproval || firstOnPlatform) && !userConfirmed && !creative.approved_by_user) {
    await q(`UPDATE posts SET status='needs_confirmation' WHERE id=$1`, [postId]);
    await notify('פוסט ממתין לאישורך', `פוסט #${postId} ל-${post.platform} מוכן. אשר אותו במרכז הפרסום.`);
    return { status: 'needs_confirmation' };
  }
  const acc = await one('SELECT * FROM social_accounts WHERE platform=$1', [post.platform]);
  if (acc.status !== 'connected') { await q(`UPDATE posts SET status='manual_pending' WHERE id=$1`, [postId]); return { status: 'manual_pending', reason: 'החשבון לא מחובר ל-API — עבר לזרימת העלאה ידנית' }; }
  await q(`UPDATE posts SET status='publishing', attempts=attempts+1 WHERE id=$1`, [postId]);
  try {
    const r = await PUBLISHERS[post.platform](post, creative);
    const vis = r.private ? { visible: false, reason: 'private' } : await verifyPublicUrl(post.platform, r.external_url);
    const status = r.private ? 'published_private' : 'published';
    await q(`UPDATE posts SET status=$2, published_at=now(), external_id=$3, external_url=$4, visibility_verified=$5, last_error=$6 WHERE id=$1`, [postId, status, r.external_id, r.external_url, vis.visible === true, r.note]);
    await log('social_publishing', 'published', `פוסט #${postId} ב-${post.platform}: ${status}${vis.visible ? ' (נראה לציבור ✓)' : ''}`, { url: r.external_url, note: r.note }, 'audit');
    if (!r.private && vis.visible === true) await recordIntegration(post.platform, 'verified', 'פרסום אמיתי בוצע ואומת כציבורי', { url: r.external_url });
    else if (r.private) await recordIntegration(post.platform, 'awaiting_approval', r.note || 'פורסם כפרטי', { url: r.external_url });
    return { status, ...r, visibility: vis };
  } catch (e) {
    const retryable = !(e instanceof HttpError) || e.status >= 500 || e.status === 429;
    const newStatus = e.code === 'TOKEN_EXPIRED' ? 'failed' : (retryable && post.attempts < 2 ? 'scheduled' : 'failed');
    await q(`UPDATE posts SET status=$2, last_error=$3, scheduled_at=CASE WHEN $2='scheduled' THEN now() + interval '15 minutes' ELSE scheduled_at END WHERE id=$1`, [postId, newStatus, String(e.message).slice(0, 500)]);
    await log('social_publishing', 'publish_failed', `פרסום פוסט #${postId} ב-${post.platform} נכשל: ${e.message}`, { retry: newStatus === 'scheduled' }, 'error');
    await notify(`פרסום נכשל ב-${post.platform}`, `${e.message}${newStatus === 'scheduled' ? ' — ניסיון חוזר בעוד 15 דקות' : ''}`, 'error');
    return { status: newStatus, error: e.message };
  }
}

// Manual workflow: the user posts the downloaded package themselves, then submits the URL; we verify it.
export async function markManualPublished(postId, url) {
  const post = await one('SELECT * FROM posts WHERE id=$1', [postId]);
  const vis = await verifyPublicUrl(post.platform, url);
  const status = vis.visible === true ? 'published' : 'manual_pending';
  await q(`UPDATE posts SET status=$2, external_url=$3, published_at=CASE WHEN $2='published' THEN now() ELSE published_at END, visibility_verified=$4, last_error=$5 WHERE id=$1`, [postId, status, url, vis.visible === true, vis.visible === true ? null : `לא אומת כציבורי: ${vis.reason || 'לא נמצא'}`]);
  await log('social_publishing', 'manual_publish', `פוסט #${postId} (${post.platform}) סומן ידנית: ${status}`, { url, vis }, 'audit');
  if (vis.visible === true) await recordIntegration(`${post.platform}_manual`, 'verified', 'פרסום ידני אומת כציבורי', { url });
  return { status, visibility: vis };
}

// ---------------- Metrics collection ----------------
export async function collectMetrics() {
  const posts = await many(`SELECT * FROM posts WHERE status IN ('published','published_private') AND external_id IS NOT NULL AND published_at > now() - interval '60 days'`);
  let updated = 0;
  for (const p of posts) {
    try {
      let m = null;
      if (p.platform === 'youtube') {
        const tok = await token('youtube');
        const r = await http(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${p.external_id}`, { headers: { authorization: `Bearer ${tok.access_token}` } });
        const s = r.items?.[0]?.statistics; if (s) m = { views: +s.viewCount || 0, likes: +s.likeCount || 0, comments: +s.commentCount || 0 };
      } else if (p.platform === 'instagram') {
        const tok = await token('instagram');
        const r = await http(`https://graph.instagram.com/v23.0/${p.external_id}/insights?metric=views,reach,likes,comments,shares,saved,ig_reels_avg_watch_time&access_token=${tok.access_token}`);
        m = Object.fromEntries((r.data || []).map(d => [d.name, d.values?.[0]?.value ?? d.total_value?.value]));
      } else if (p.platform === 'tiktok') {
        const tok = await token('tiktok');
        const r = await http('https://open.tiktokapis.com/v2/video/query/?fields=id,view_count,like_count,comment_count,share_count', { method: 'POST', headers: { authorization: `Bearer ${tok.access_token}` }, json: { filters: { video_ids: [p.external_id] } } });
        const v = r.data?.videos?.[0]; if (v) m = { views: v.view_count, likes: v.like_count, comments: v.comment_count, shares: v.share_count };
      }
      if (m) { await q('UPDATE posts SET metrics=$2, metrics_updated_at=now() WHERE id=$1', [p.id, JSON.stringify(m)]); updated++; }
    } catch (e) { await log('analytics', 'metrics_failed', `איסוף נתונים לפוסט #${p.id} נכשל: ${e.message}`, {}, 'warn'); }
  }
  return { updated, total: posts.length };
}

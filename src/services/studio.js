// AI Creative Advertising Studio — renders finished vertical videos (1080x1920) and images per product.
// Pipeline: concepts (Claude or fact-only templates) → style-specific scene frames (SVG→PNG) →
// ffmpeg motion + transitions + original synthesized music bed (+ optional AI voiceover) → QA.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { q, one, many } from '../db.js';
import { svgToPngIsolated as svgToPng, esc, wrap, isHebrew } from '../lib/render.js';
import { markSvg } from '../lib/brand.js';
import { log, http, getSecret, assertRunning, publicBaseUrl } from '../lib/core.js';
import { STYLES, styleFor, templateConcepts, llmConcepts, qaCheck, captionFor } from './copy.js';
import { bestLinkForProduct } from './links.js';

export const MEDIA_DIR = process.env.MEDIA_DIR || path.resolve('data/media');
fs.mkdirSync(MEDIA_DIR, { recursive: true });

function run(cmd, args, { timeout = 180000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} timeout`)); }, timeout);
    p.on('close', code => { clearTimeout(t); code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.slice(-600)}`)); });
  });
}

const RIGHTS_OK = ['merchant_feed', 'own_photo', 'licensed', 'generated'];

async function productImageDataUri(p) {
  if (!RIGHTS_OK.includes(p.image_rights)) return null;
  const src = (p.images || [])[0];
  if (!src) return null;
  try {
    if (src.startsWith('/media/')) {
      const f = path.join(MEDIA_DIR, src.replace('/media/', ''));
      const ext = path.extname(f).slice(1) || 'png';
      return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${fs.readFileSync(f).toString('base64')}`;
    }
    const res = await http(src, { raw: true, timeout: 15000 });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get('content-type') || 'image/jpeg';
    if (!/image\/(png|jpe?g|webp)/.test(ct) || ct.includes('webp')) return null; // resvg: png/jpeg only
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch { return null; }
}

// ---------- Scene frame design (one per style, not a single generic template) ----------
export function sceneSvg({ style, scene, index, total, product, img, lang, W = 1080, H = 1920 }) {
  const S = STYLES[style]; const [bg, accent, fg] = S.palette;
  const rtl = lang === 'he' || isHebrew(scene.text);
  const dir = rtl ? 'rtl' : 'ltr';
  const xText = rtl ? W - 90 : 90;
  const anchor = rtl ? 'end' : 'start'; // resvg: with direction=rtl, "end" aligns the right edge to x
  const landscape = W > H;
  // Feature scenes written as "Label: value" become a spec card (small label + big value).
  const m = scene.type === 'feature' && String(scene.text).match(/^([^:]{2,30}):\s*(.+)$/);
  const label = m ? m[1].trim() : null;
  const value = m ? m[2].trim() : scene.text;
  const fontSize = landscape ? 76 : scene.type === 'hook' ? 92 : scene.type === 'cta' ? 78 : m ? 104 : 70;
  const lines = wrap(value, landscape ? 24 : scene.type === 'hook' ? 16 : m ? 14 : 20).slice(0, landscape ? 3 : 5);
  const blockH = lines.length * fontSize * 1.18 + (label ? 80 : 0);
  const textBlockY = img ? 1180 : landscape ? Math.max(140, (H - blockH) / 2 + fontSize) : Math.round((H - blockH) / 2 + fontSize * 0.8);
  const labelEl = label ? `<text x="${xText}" y="${textBlockY - 60}" direction="${dir}" text-anchor="${anchor}" font-family="Heebo" font-weight="700" font-size="40" letter-spacing="4" fill="${accent}">${esc(label.toUpperCase())}</text>` : '';
  const cardEl = label ? `<rect x="60" y="${textBlockY - 140}" width="${W - 120}" height="${blockH + 150}" rx="${style === 'luxury_cinematic' ? 0 : 40}" fill="${fg}" fill-opacity="0.05" stroke="${accent}" stroke-opacity="0.5" stroke-width="2"/>` : '';
  const textEls = cardEl + labelEl + lines.map((l, i) => `<text x="${xText}" y="${textBlockY + (label ? 70 : 0) + i * fontSize * 1.18}" direction="${dir}" text-anchor="${anchor}" font-family="${S.font}" font-weight="700" font-size="${fontSize}" fill="${fg}">${esc(l)}</text>`).join('');
  const bigIndex = scene.type === 'feature' && !landscape ? `<text x="${rtl ? 90 : W - 90}" y="${textBlockY - 160}" text-anchor="${rtl ? 'start' : 'end'}" font-family="Rubik" font-weight="700" font-size="220" fill="${accent}" opacity="0.18">0${index}</text>` : '';
  const progress = Array.from({ length: total }, (_, i) => `<rect x="${90 + i * ((W - 180) / total)}" y="120" width="${(W - 180) / total - 12}" height="8" rx="4" fill="${fg}" opacity="${i <= index ? 0.95 : 0.25}"/>`).join('');
  const badge = scene.type === 'cta' ? `<rect x="90" y="${textBlockY + lines.length * fontSize * 1.18 + 30}" width="${W - 180}" height="130" rx="65" fill="${accent}"/><text x="${W / 2}" y="${textBlockY + lines.length * fontSize * 1.18 + 116}" text-anchor="middle" font-family="Rubik" font-weight="700" font-size="54" fill="${style === 'practical_demo' ? '#fff' : bg}">${lang === 'he' ? 'הקישור בביו' : 'Link in bio →'}</text>` : '';
  let deco = '';
  if (style === 'luxury_cinematic') deco = `<rect x="60" y="60" width="${W - 120}" height="${H - 120}" fill="none" stroke="${accent}" stroke-width="2" opacity="0.6"/><line x1="${W / 2 - 80}" y1="${textBlockY - 90}" x2="${W / 2 + 80}" y2="${textBlockY - 90}" stroke="${accent}" stroke-width="3"/>`;
  if (style === 'tech_modern') deco = `${Array.from({ length: Math.floor(H / 170) }, (_, i) => `<line x1="0" y1="${i * 170}" x2="${W}" y2="${i * 170 + 40}" stroke="${accent}" stroke-width="1" opacity="0.12"/>`).join('')}<circle cx="${W - 120}" cy="380" r="260" fill="${accent}" opacity="0.18"/><circle cx="160" cy="${H - 420}" r="200" fill="#2DD4A7" opacity="0.12"/>`;
  if (style === 'practical_demo') deco = `<rect x="0" y="0" width="${W}" height="${H}" fill="${bg}"/><rect x="0" y="${H - 300}" width="${W}" height="300" fill="${accent}" opacity="0.08"/>`;
  if (style === 'lifestyle') deco = `<circle cx="${W / 2}" cy="${img ? 640 : 520}" r="420" fill="${accent}" opacity="0.14"/><circle cx="${W - 140}" cy="${H - 260}" r="120" fill="${accent}" opacity="0.2"/>`;
  const imgEl = img ? `<clipPath id="c"><rect x="140" y="260" width="${W - 280}" height="${W - 280}" rx="${style === 'luxury_cinematic' ? 0 : 48}"/></clipPath><rect x="140" y="260" width="${W - 280}" height="${W - 280}" rx="${style === 'luxury_cinematic' ? 0 : 48}" fill="#fff"/><image href="${img}" x="160" y="280" width="${W - 320}" height="${W - 320}" preserveAspectRatio="xMidYMid meet" clip-path="url(#c)"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="bgG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="${style === 'practical_demo' ? bg : '#000'}" stop-opacity="${style === 'practical_demo' ? 1 : 0.9}"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#bgG)"/>${deco}${progress}${imgEl}${bigIndex}${textEls}${badge}
  <g transform="translate(90,${H - 190}) scale(0.125)">${markSvg(512).replace(/<\/?svg[^>]*>/g, '')}</g>
  <text x="170" y="${H - 140}" font-family="Rubik" font-weight="700" font-size="40" fill="${fg}">kuriofind</text>
  <text x="${W - 90}" y="${H - 140}" text-anchor="end" font-family="Heebo" font-size="30" fill="${fg}" opacity="0.75">${lang === 'he' ? 'פרסומת · ויזואל AI' : '#ad · AI-generated visuals'}</text>
</svg>`;
}

// Original music bed synthesized with ffmpeg (no licensing issues). Different mood per style.
const MUSIC = {
  pad_low: [[110, 164.8, 220], [98, 146.8, 196], [87.3, 130.8, 174.6], [98, 146.8, 196]],
  pulse: [[220, 277.2, 329.6], [246.9, 311.1, 370], [196, 246.9, 293.7], [220, 277.2, 329.6]],
  bright: [[261.6, 329.6, 392], [293.7, 370, 440], [329.6, 415.3, 493.9], [293.7, 370, 440]],
  warm: [[174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 207.7, 246.9], [196, 246.9, 293.7]],
};
function musicExpr(kind, total) {
  const chords = MUSIC[kind] || MUSIC.warm; const seg = total / chords.length;
  const parts = chords.map((ch, i) => `between(t,${(i * seg).toFixed(2)},${((i + 1) * seg).toFixed(2)})*(${ch.map(f => `sin(2*PI*${f}*t)`).join('+')})`).join('+');
  const pulse = kind === 'pulse' ? '*(0.6+0.4*abs(sin(2*PI*2*t)))' : kind === 'bright' ? '*(0.7+0.3*abs(sin(2*PI*1*t)))' : '';
  return `0.06*(${parts})${pulse}`;
}

async function voiceover(text, lang, outFile) {
  const key = await getSecret('openai_api_key');
  if (!key) return false;
  const res = await http('https://api.openai.com/v1/audio/speech', { method: 'POST', raw: true, headers: { authorization: `Bearer ${key}` }, json: { model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts', voice: 'alloy', input: text, response_format: 'mp3' }, timeout: 60000 });
  if (!res.ok) throw new Error('TTS failed: HTTP ' + res.status);
  fs.writeFileSync(outFile, Buffer.from(await res.arrayBuffer()));
  return true;
}

export async function renderVideo({ product, concept, lang, outBase }) {
  const style = concept.style || styleFor(product);
  const S = STYLES[style];
  const img = await productImageDataUri(product);
  const scenes = concept.scenes.slice(0, 6);
  const per = S.pace === 'fast' ? 2.2 : S.pace === 'slow' ? 3.4 : 2.8;
  const xf = 0.4;
  const dir = `${outBase}_frames`; fs.mkdirSync(dir, { recursive: true });
  for (const [i, sc] of scenes.entries()) fs.writeFileSync(path.join(dir, `s${i}.png`), await svgToPng(sceneSvg({ style, scene: sc, index: i, total: scenes.length, product, img, lang }), 1080));
  const total = scenes.length * per - (scenes.length - 1) * xf;
  const args = ['-y'];
  scenes.forEach((_, i) => args.push('-loop', '1', '-t', String(per), '-framerate', '30', '-i', path.join(dir, `s${i}.png`)));
  const music = path.join(dir, 'music.wav');
  await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', `aevalsrc='${musicExpr(S.music, total)}':s=44100:d=${total.toFixed(2)}`, '-af', `afade=t=in:d=0.6,afade=t=out:st=${(total - 1).toFixed(2)}:d=1,lowpass=f=3000`, music]);
  args.push('-i', music);
  let vo = null;
  try { const f = path.join(dir, 'vo.mp3'); if (await voiceover(scenes.map(s => s.text).join('. '), lang, f)) vo = f; } catch (e) { await log('video_production', 'tts_failed', e.message, {}, 'warn'); }
  if (vo) args.push('-i', vo);
  // Subtle push-in per scene (motion), then crossfades.
  const zoom = style === 'luxury_cinematic' ? 0.0006 : 0.0012;
  let fc = scenes.map((_, i) => `[${i}:v]scale=1188:2112,zoompan=z='min(zoom+${zoom},1.06)':d=${Math.round(per * 30)}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1080x1920:fps=30,format=yuv420p,setpts=PTS-STARTPTS[v${i}]`).join(';');
  let last = 'v0';
  for (let i = 1; i < scenes.length; i++) {
    const off = (i * per - i * xf).toFixed(2);
    const tr = style === 'tech_modern' ? 'slideleft' : style === 'luxury_cinematic' ? 'fadeblack' : 'fade';
    fc += `;[${last}][v${i}]xfade=transition=${tr}:duration=${xf}:offset=${off}[x${i}]`; last = `x${i}`;
  }
  const mi = scenes.length;
  fc += vo ? `;[${mi}:a]volume=0.5[m];[${mi + 1}:a]adelay=300|300,volume=1.6[vo];[m][vo]amix=inputs=2:duration=first[a]` : `;[${mi}:a]anull[a]`;
  const out = `${outBase}.mp4`;
  args.push('-filter_complex', fc, '-map', `[${last}]`, '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-t', total.toFixed(2), out);
  await run('ffmpeg', args, { timeout: 300000 });
  const thumb = `${outBase}_thumb.jpg`;
  await run('ffmpeg', ['-y', '-i', path.join(dir, 's0.png'), '-vf', 'scale=540:960', '-q:v', '3', thumb]);
  fs.rmSync(dir, { recursive: true, force: true });
  return { file: out, thumb, duration: total, style, hasVoiceover: !!vo, usedProductImage: !!img };
}

export async function renderImages({ product, concept, lang, outBase }) {
  const style = concept.style || styleFor(product);
  const img = await productImageDataUri(product);
  const out = [];
  const feat = concept.scenes.find(s => s.type === 'feature') || concept.scenes[0];
  const formats = [['story', 1080, 1920, concept.scenes[0]], ['feed', 1080, 1350, { ...concept.scenes[0] }], ['feature', 1080, 1350, feat], ['thumb', 1280, 720, concept.scenes[0]]];
  for (const [name, W, H, scene] of formats) {
    let svg = sceneSvg({ style, scene, index: 0, total: 1, product, img: name === 'thumb' ? null : img, lang, W, H });
    if (name !== 'story') svg = svg.replace(/<rect x="[\d.]+" y="120"[^>]*\/>/g, ''); // no story progress bar on static formats
    const f = `${outBase}_${name}.png`;
    fs.writeFileSync(f, await svgToPng(svg, W));
    out.push({ format: name, file: f, width: W, height: H });
  }
  return out;
}

const rel = f => '/media/' + path.relative(MEDIA_DIR, f).split(path.sep).join('/');

// Generate a full creative set for a product: N concepts × (video + 4 images) + platform captions + QA.
export async function createAdsForProduct(productId, { lang = 'en', concepts: nConcepts = 3, campaignId = null } = {}) {
  await assertRunning();
  const p = await one('SELECT * FROM products WHERE id=$1', [productId]);
  if (!p) throw new Error('product not found');
  let concepts = null;
  try { concepts = await llmConcepts(p, lang, nConcepts); } catch (e) { await log('creative_director', 'llm_failed', `Claude לא זמין, עובר לתבניות עובדתיות: ${e.message}`, {}, 'warn'); }
  if (!concepts?.length) concepts = templateConcepts(p, lang);
  concepts = concepts.slice(0, nConcepts);
  const link = await bestLinkForProduct(productId);
  const dir = path.join(MEDIA_DIR, `p${productId}`); fs.mkdirSync(dir, { recursive: true });
  const created = [];
  for (const [i, c] of concepts.entries()) {
    await assertRunning();
    const base = path.join(dir, `${Date.now()}_${i}_${c.concept || 'c'}`);
    const v = await renderVideo({ product: p, concept: c, lang, outBase: base });
    const imgs = await renderImages({ product: p, concept: c, lang, outBase: base });
    const goUrl = link ? `${publicBaseUrl()}/go/${link.slug}` : '(no verified link)';
    for (const platform of ['tiktok', 'instagram', 'youtube']) {
      const cap = captionFor(p, c, platform, lang, goUrl);
      const qa = qaCheck({ product: p, concept: c, caption: cap.caption, disclosure: cap.disclosure, link, platform, imageRights: v.usedProductImage ? 'ok' : 'none' });
      const row = await one(`INSERT INTO creatives(product_id,campaign_id,kind,style,concept,platform,lang,hook,script,caption,hashtags,disclosure,file_path,thumb_path,width,height,duration_sec,ai_generated,providers,qa_status,qa_report)
        VALUES ($1,$2,'video',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,1080,1920,$14,true,$15,$16,$17) RETURNING id`,
      [productId, campaignId, v.style, c.label || c.concept, platform, lang, c.hook, JSON.stringify(c), cap.caption, JSON.stringify(cap.caption.match(/#[\p{L}\d_]+/gu) || []), cap.disclosure, rel(v.file), rel(v.thumb), v.duration, JSON.stringify({ copy: c.generator, voice: v.hasVoiceover ? 'openai_tts' : 'none', music: 'kuriofind_synth', title: cap.title }), qa.pass ? 'passed' : 'blocked', JSON.stringify(qa)]);
      created.push(row.id);
    }
    for (const im of imgs) {
      await q(`INSERT INTO creatives(product_id,campaign_id,kind,style,concept,platform,lang,hook,script,file_path,width,height,ai_generated,qa_status) VALUES ($1,$2,'image',$3,$4,$5,$6,$7,$8,$9,$10,$11,true,'n/a')`,
        [productId, campaignId, v.style, (c.label || c.concept) + ' · ' + im.format, im.format === 'thumb' ? 'youtube' : 'instagram', lang, c.hook, JSON.stringify(c), rel(im.file), im.width, im.height]);
    }
  }
  await log('video_production', 'ads_created', `נוצרו ${concepts.length} קונספטים (וידאו + 4 תמונות לכל אחד) ל-${p.name}`, { productId, link: !!link });
  return { productId, concepts: concepts.length, videoCreatives: created.length, hasVerifiedLink: !!link };
}

// Re-run QA (e.g. after a link becomes verified).
export async function rerunQa(creativeId) {
  const c = await one('SELECT * FROM creatives WHERE id=$1', [creativeId]);
  const p = await one('SELECT * FROM products WHERE id=$1', [c.product_id]);
  const link = await bestLinkForProduct(c.product_id);
  let caption = c.caption;
  if (link) caption = caption.replace(/\(no verified link\)/g, `${publicBaseUrl()}/go/${link.slug}`);
  const qa = qaCheck({ product: p, concept: c.script, caption, disclosure: c.disclosure, link, platform: c.platform, imageRights: 'ok' });
  await q('UPDATE creatives SET caption=$2, qa_status=$3, qa_report=$4 WHERE id=$1', [creativeId, caption, qa.pass ? 'passed' : 'blocked', JSON.stringify(qa)]);
  return qa;
}

// Copywriting + claims QA. Copy may only use facts stored on the product record (specs/claims with sources).
import { getSecret, http, log } from '../lib/core.js';

export const STYLES = {
  luxury_cinematic: { he: 'קולנועי יוקרתי', pace: 'slow', palette: ['#0A0A0F', '#C9A86A', '#F5F1E8'], font: 'Rubik', music: 'pad_low' },
  tech_modern: { he: 'טכנולוגי מודרני', pace: 'fast', palette: ['#0A0E1A', '#7B61FF', '#F2F4FF'], font: 'Rubik', music: 'pulse' },
  practical_demo: { he: 'הדגמה מעשית', pace: 'medium', palette: ['#FFF8F0', '#FF6B4A', '#1A1A1A'], font: 'Heebo', music: 'bright' },
  lifestyle: { he: 'לייפסטייל', pace: 'medium', palette: ['#13202B', '#FFC23D', '#F4F1EA'], font: 'Heebo', music: 'warm' },
};

export function styleFor(product) {
  const c = (product.category || '').toLowerCase();
  if ((product.price || 0) >= 250 || /watch|jewel|luxury|premium/.test(c)) return 'luxury_cinematic';
  if (/gadget|smart_home|tech|electronics/.test(c)) return 'tech_modern';
  if (/kitchen|home_improvement|cleaning|tools/.test(c)) return 'practical_demo';
  return 'lifestyle';
}

export const DISCLOSURE = {
  en: { tiktok: '#ad · Affiliate link — I may earn a commission. AI-generated visuals.', instagram: 'Affiliate link: I may earn a commission if you buy through it. Visuals are AI-generated. #ad', youtube: 'This video contains affiliate links. If you buy through them, Kuriofind may earn a commission at no extra cost to you. Visuals are AI-generated.', web: 'As an affiliate, Kuriofind may earn from qualifying purchases.' },
  he: { tiktok: '#פרסומת · קישור שותפים — ייתכן שנקבל עמלה. הוויזואל נוצר ב-AI.', instagram: 'קישור שותפים: ייתכן שנקבל עמלה על רכישה דרכו. הוויזואל נוצר ב-AI. #פרסומת', youtube: 'הסרטון כולל קישורי שותפים. רכישה דרכם עשויה לזכות את Kuriofind בעמלה, ללא עלות נוספת עבורך. הוויזואל נוצר ב-AI.', web: 'כשותף, Kuriofind עשויה להרוויח מרכישות מזכות.' },
};
// Amazon requires this exact statement wherever Amazon links appear.
export const AMAZON_STATEMENT = 'As an Amazon Associate I earn from qualifying purchases.';

// Facts the copy is allowed to use.
export function factSheet(p) {
  const facts = [];
  for (const [k, v] of Object.entries(p.specs || {})) {
    if (['trend_term', 'wikipedia_article', 'is_product_type', 'uniqueness'].includes(k)) continue;
    if (v !== null && v !== '' && typeof v !== 'object') facts.push({ key: k, text: `${k}: ${v}` });
  }
  for (const c of p.claims || []) if (c && c.text && c.source) facts.push({ key: 'claim', text: c.text, source: c.source });
  return facts;
}

// Deterministic, fact-only copy (used when no LLM key is configured, and as a fallback).
export function templateConcepts(p, lang = 'en') {
  const facts = factSheet(p).slice(0, 4);
  const name = lang === 'he' ? (p.name_he || p.name) : p.name;
  const style = styleFor(p);
  const featureLines = facts.length ? facts.map(f => f.text) : [lang === 'he' ? 'פרטים מלאים בקישור' : 'Full details at the link'];
  const hooks = lang === 'he'
    ? { luxury_cinematic: `פרט אחד שעושה את ההבדל: ${name}`, tech_modern: `גאדג'ט שכדאי להכיר: ${name}`, practical_demo: `ככה ${name} עובד בפועל`, lifestyle: `הדבר הקטן שמשדרג את היום: ${name}` }
    : { luxury_cinematic: `Quiet details. ${name}.`, tech_modern: `A gadget worth knowing: ${name}`, practical_demo: `Here's how ${name} works`, lifestyle: `The small upgrade: ${name}` };
  const cta = lang === 'he' ? 'פרטים ומחיר עדכני בקישור' : 'Details & current price at the link';
  const base = { style, hook: hooks[style], scenes: [{ type: 'hook', text: hooks[style] }, ...featureLines.map(t => ({ type: 'feature', text: t })), { type: 'cta', text: cta }], cta, facts_used: facts.map(f => f.text), generator: 'template' };
  // Three genuinely different angles, all built from the same verified facts. Problem hooks are questions, never claims.
  const Q = {
    en: { kitchen: 'Want an easier way to cook at home?', gadgets: 'Desk full of cables and chargers?', smart_home: 'Want your home to handle the small stuff?', travel: 'Packing always a puzzle?', beauty: 'Looking to simplify your routine?', accessories: 'Small upgrade, everyday use?', everyday: 'Little things that make a day easier?', lifestyle: 'Looking for a small everyday upgrade?' },
    he: { kitchen: 'מחפשים דרך קלה יותר לבשל בבית?', gadgets: 'השולחן מלא כבלים ומטענים?', smart_home: 'רוצים שהבית יטפל בדברים הקטנים?', travel: 'האריזה תמיד מסובכת?', beauty: 'רוצים שגרה פשוטה יותר?', accessories: 'שדרוג קטן לשימוש יומיומי?', everyday: 'דברים קטנים שמקלים על היום?', lifestyle: 'מחפשים שדרוג יומיומי קטן?' },
  };
  const feats = featureLines.map(t => ({ type: 'feature', text: t }));
  const ctaS = { type: 'cta', text: cta };
  return [
    { ...base, concept: 'feature_showcase', label: lang === 'he' ? 'הצגת תכונות' : 'Feature showcase', scenes: [{ type: 'hook', text: hooks[style] }, ...feats, ctaS] },
    { ...base, concept: 'problem_solution', label: lang === 'he' ? 'שאלה ופתרון' : 'Question → answer', hook: Q[lang][p.category] || Q[lang].everyday, scenes: [{ type: 'hook', text: Q[lang][p.category] || Q[lang].everyday }, { type: 'hook', text: lang === 'he' ? `תכירו: ${name}` : `Meet: ${name}` }, ...feats.slice(0, 3), ctaS] },
    { ...base, concept: 'quick_facts', label: lang === 'he' ? '3 עובדות מהירות' : '3 quick facts', hook: lang === 'he' ? `3 דברים על ${name}` : `3 things about ${name}`, scenes: [{ type: 'hook', text: lang === 'he' ? `3 דברים על ${name}` : `3 things about ${name}` }, ...feats.slice(0, 3), ctaS] },
  ];
}

// LLM copy through Claude (user's own key). Strictly grounded in the fact sheet.
export async function llmConcepts(p, lang = 'en', n = 3) {
  const key = await getSecret('anthropic_api_key');
  if (!key) return null;
  const facts = factSheet(p);
  const sys = `You write short-form ad scripts for Kuriofind, an affiliate product-discovery media brand. HARD RULES: use ONLY the facts provided; never invent specs, numbers, reviews, testimonials, results, or personal experience; never say or imply anyone tested or owns the product; no superlatives like "best"/"#1" unless a fact says so; no health/medical/financial claims; no urgency claims about stock or price. Output JSON only.`;
  const user = `Language: ${lang === 'he' ? 'Hebrew' : 'English'}\nProduct: ${p.name}\nCategory: ${p.category}\nStyle: ${styleFor(p)}\nFACTS (the only allowed claims):\n${facts.map((f, i) => `${i + 1}. ${f.text}`).join('\n') || '(none — keep copy generic and descriptive, no claims)'}\n\nReturn {"concepts":[{"concept":"slug","label":"short label","hook":"<=10 words","scenes":[{"type":"hook|feature|cta","text":"<=12 words"}],"facts_used":["exact fact text used"]}]} with ${n} different creative angles, 4-6 scenes each.`;
  const r = await http('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, json: { model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 1500, system: sys, messages: [{ role: 'user', content: user }] }, timeout: 60000 });
  const text = (r.content || []).map(c => c.text || '').join('');
  const json = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  await log('creative_director', 'llm_concepts', `נוצרו ${json.concepts?.length || 0} קונספטים עם Claude עבור ${p.name}`);
  return json.concepts.map(c => ({ ...c, style: styleFor(p), generator: 'claude' }));
}

const BANNED = [
  { re: /\b(i|we)\s+(tested|tried|use|used|love|own|bought)\b/i, why: 'טענה לניסיון אישי' },
  { re: /(בדקנו|ניסינו|אני משתמש|אנחנו משתמשים|קניתי)/, why: 'טענה לניסיון אישי' },
  { re: /\b(best|#1|number one|guaranteed|miracle|cure[sd]?|clinically|doctor[- ]recommended|risk[- ]free)\b/i, why: 'טענה חזקה לא מבוססת' },
  { re: /(הכי טוב|מספר 1|מובטח|מרפא|קליני|מומלץ על ידי רופאים)/, why: 'טענה חזקה לא מבוססת' },
  { re: /\b(customers? (say|love)|5[- ]stars?|rated \d|reviews say|testimonial)\b/i, why: 'ביקורות/המלצות לקוחות' },
  { re: /(לקוחות אומרים|5 כוכבים|ביקורות)/, why: 'ביקורות/המלצות לקוחות' },
  { re: /\b(only \d+ left|selling out|last chance|today only|price (drop|ends))\b/i, why: 'דחיפות/מחיר לא מאומת' },
  { re: /(נשארו רק|אוזל|הזדמנות אחרונה|רק היום)/, why: 'דחיפות/מחיר לא מאומת' },
];

// Quality Assurance Agent — returns {pass, issues[]}
export function qaCheck({ product, concept, caption, disclosure, link, platform, imageRights }) {
  const issues = [];
  const allText = [concept?.hook, ...(concept?.scenes || []).map(s => s.text), caption].filter(Boolean).join(' \n ');
  for (const b of BANNED) if (b.re.test(allText)) issues.push({ severity: 'block', code: 'banned_claim', msg: `${b.why}: "${allText.match(b.re)[0]}"` });
  // Every number in the copy must appear in the product's fact sheet.
  const factText = factSheet(product).map(f => f.text).join(' ') + ' ' + (product.name || '');
  for (const num of allText.match(/\d+(?:[.,]\d+)?\s?(%|mah|w|h|hours?|min|mm|cm|kg|g|gb|tb|inch|"|ml|l)?/gi) || []) {
    const core = num.match(/\d+(?:[.,]\d+)?/)[0];
    if (/^(1|2|3)$/.test(core) && /3 (things|quick)|3 דברים|3 עובדות/i.test(allText)) continue;
    if (!factText.includes(core)) issues.push({ severity: 'block', code: 'unsupported_number', msg: `המספר "${num.trim()}" לא מופיע בנתוני המוצר המאומתים` });
  }
  if (!disclosure || !/(#ad|affiliate|commission|שותפים|עמלה|#פרסומת)/i.test(disclosure)) issues.push({ severity: 'block', code: 'missing_disclosure', msg: 'חסר גילוי נאות על קישור שותפים' });
  if (product.network_id === 'amazon_us' && platform === 'web' && !(caption || '').includes(AMAZON_STATEMENT)) issues.push({ severity: 'block', code: 'amazon_statement', msg: 'חסרה הצהרת Amazon Associate' });
  if (!link) issues.push({ severity: 'block', code: 'no_verified_link', msg: 'אין קישור אפיליאייט מאומת — אסור לפרסם' });
  if (imageRights === 'none_used_product_image') issues.push({ severity: 'block', code: 'image_rights', msg: 'תמונת מוצר בלי זכויות שימוש' });
  if (product.status === 'unavailable') issues.push({ severity: 'block', code: 'unavailable', msg: 'המוצר מסומן כלא זמין' });
  if (!factSheet(product).length) issues.push({ severity: 'warn', code: 'no_facts', msg: 'אין עובדות מאומתות על המוצר — הקופי יהיה כללי' });
  return { pass: !issues.some(i => i.severity === 'block'), issues, checkedAt: new Date().toISOString() };
}

export function hashtagsFor(p, platform) {
  const cat = { gadgets: ['gadgets', 'techfinds', 'coolgadgets'], smart_home: ['smarthome', 'homeupgrade'], kitchen: ['kitchenfinds', 'kitchengadgets'], beauty: ['beautyfinds'], travel: ['travelessentials', 'travelhacks'], accessories: ['accessories'], everyday: ['usefulfinds'], lifestyle: ['lifestylefinds'] }[p.category] || ['finds'];
  const base = ['kuriofind', ...cat, platform === 'youtube' ? 'shorts' : 'ad'];
  return [...new Set(base)].slice(0, platform === 'instagram' ? 8 : 5).map(h => '#' + h);
}

export function captionFor(p, concept, platform, lang, goUrl) {
  const d = DISCLOSURE[lang][platform] || DISCLOSURE[lang].web;
  const tags = hashtagsFor(p, platform).join(' ');
  const amazon = p.network_id === 'amazon_us' ? `\n${AMAZON_STATEMENT}` : '';
  if (platform === 'youtube') return { title: `${concept.hook}`.slice(0, 95) + ' #shorts', caption: `${concept.hook}\n\n${goUrl}\n\n${d}${amazon}\n\n${tags}`, disclosure: d };
  if (platform === 'instagram') return { caption: `${concept.hook}\n\n${lang === 'he' ? 'הקישור בביו' : 'Link in bio'} 🔗\n\n${d}${amazon}\n\n${tags}`, disclosure: d };
  return { caption: `${concept.hook} ${tags}\n${d}${amazon}`.slice(0, 2200), disclosure: d };
}

// Brand profile kit + affiliate application drafts. Everything here is a draft for the user's review:
// nothing is submitted automatically, and fields that need the user's real details are left explicitly empty.
import { publicBaseUrl } from '../lib/core.js';
import { getSetting } from '../db.js';

const LIMITS = { tiktok_bio: 80, instagram_bio: 150, instagram_name: 30, tiktok_name: 30, youtube_description: 1000, youtube_name: 100 };

export async function profileKit() {
  const base = publicBaseUrl();
  const domain = (await getSetting('public_domain', null)) || base;
  const social = (await getSetting('social_profiles', {})) || {};
  const biz = (await getSetting('business', {})) || {};
  const linkPage = `${domain}/links`;

  const profiles = {
    tiktok: {
      display_name: 'Kuriofind', username: '@kuriofind', category: 'Business account → Media / Shopping & Retail',
      bio_en: 'Curious finds, worth discovering 🔎 Gadgets & smart home. #ad links below', bio_he: 'מוצרים סקרנים ששווה לגלות 🔎 גאדג\'טים ובית חכם. #פרסומת',
      link: linkPage, limits: { bio: LIMITS.tiktok_bio, name: LIMITS.tiktok_name },
      settings: ['להפעיל "תוכן ממותג" (Branded content) בכל פוסט עם קישור שותפים', 'לסמן "תוכן שנוצר ב-AI" בכל סרטון עם ויזואל AI', 'חשבון ציבורי (נדרש לתוכניות שותפים)'],
    },
    instagram: {
      display_name: 'Kuriofind · Curious finds', username: '@kuriofind', category: 'Professional account → Creator, category: Shopping & retail (or Media/News company)',
      bio_en: 'Curious finds, worth discovering 🔎\nGadgets · smart home · useful everyday stuff\nAffiliate links — we may earn a commission. AI-assisted visuals.',
      bio_he: 'מוצרים סקרנים ששווה לגלות 🔎\nגאדג\'טים · בית חכם · דברים שימושיים\nקישורי שותפים — ייתכן שנקבל עמלה. ויזואל בעזרת AI.',
      link: linkPage, limits: { bio: LIMITS.instagram_bio, name: LIMITS.instagram_name },
      settings: ['חשבון Professional (Creator או Business) — נדרש ל-API ול-Awin', 'לחבר לדף פייסבוק (נדרש להרשמה ל-Awin דרך אינסטגרם)', 'להשתמש בתווית "AI info" ובסימון "Paid partnership"/#ad'],
    },
    youtube: {
      display_name: 'Kuriofind', username: '@kuriofind', category: 'Science & Technology',
      bio_en: `Kuriofind finds useful gadgets, smart-home upgrades and everyday products people are curious about — and explains what they actually do, in under a minute.

New Shorts every week. Plain-English guides on our website: ${domain}/guides

Transparency: some links in our videos are affiliate links. If you buy through them, Kuriofind may earn a commission at no extra cost to you. Our video visuals are AI-assisted and labeled. We describe products from the merchant's published information and don't claim to have tested a product unless we say so.

Business enquiries: ${biz.contact_email || '[האימייל העסקי שלך]'}`,
      bio_he: null, link: linkPage, limits: { bio: LIMITS.youtube_description, name: LIMITS.youtube_name },
      keywords: ['gadgets', 'tech finds', 'smart home', 'useful products', 'kuriofind', 'cool gadgets', 'product discovery'],
      settings: ['בכל סרטון: "Altered or synthetic content" = Yes', 'בכל סרטון עם קישור: לסמן "Includes paid promotion"', 'קישורים: אתר + /links בכותרת הערוץ'],
    },
  };
  for (const p of Object.values(profiles)) {
    p.checks = { bio_en: p.bio_en.length <= p.limits.bio, bio_he: !p.bio_he || p.bio_he.length <= p.limits.bio, name: p.display_name.length <= p.limits.name, bio_en_len: p.bio_en.length, bio_he_len: p.bio_he?.length ?? null };
  }

  const missing = [];
  if (!biz.legal_name) missing.push('שם משפטי של העוסק המורשה (הגדרות → פרטי העסק)');
  if (!biz.contact_email) missing.push('אימייל עסקי (הגדרות → פרטי העסק)');
  if (domain.includes('railway.app')) missing.push('מומלץ: דומיין kuriofind.com (כ-$12 לשנה — דורש את אישורך לרכישה) במקום כתובת Railway');
  const urls = [domain, ...['tiktok', 'instagram', 'youtube'].map(k => social[k]).filter(Boolean)];
  const YOU = '[ימולא על ידך — מידע אמיתי בלבד]';

  const promoDescription = `Kuriofind (${domain}) is a product-discovery publisher for gadgets, smart-home and useful everyday products. We publish plain-English guides on our website and short-form vertical videos on TikTok, Instagram Reels and YouTube Shorts that explain what a product does, based on the merchant's published specifications. Every promotional post is clearly labeled as an ad/affiliate content, and AI-assisted visuals are labeled on each platform. We do not use coupon/cashback models, paid search on brand terms, email spam or incentivized clicks. Audience: English-speaking, primarily US/UK/EU. Operated by an Israeli registered business (Osek Murshe).`;

  const applications = {
    aliexpress: {
      network: 'AliExpress Portals', url: 'https://portals.aliexpress.com', status: 'draft',
      fields: [
        ['חשבון', 'התחברות עם חשבון AliExpress רגיל (מומלץ האימייל העסקי של המותג)'],
        ['סוג חשבון (אדם פרטי / עסק)', 'עסק — עוסק מורשה. אם הטופס מציע רק "Individual", לבחור Individual עם שמך המלא כפי שמופיע בתעודה'],
        ['מדינה', 'Israel — אם ישראל לא ברשימה: לעצור ולהודיע לי (לא לבחור מדינה אחרת)'],
        ['שם מלא / שם החברה', YOU],
        ['ערוץ קידום ראשי', `Website: ${domain}`],
        ['ערוצים נוספים', urls.length > 1 ? urls.slice(1).join(' , ') : 'יתווספו אחרי פתיחת החשבונות ברשתות'],
        ['קטגוריות', 'Consumer Electronics, Home & Garden, Home Improvement, Phones & Accessories, Beauty & Health, Luggage & Bags'],
        ['תיאור הערוץ', promoDescription],
        ['קהל/מדינות יעד', 'United States, United Kingdom, Canada, Australia, EU'],
        ['מספר עוקבים / תנועה', 'האמת בלבד: ערוץ חדש — אין עדיין תנועה משמעותית'],
        ['פרטי מס ותשלום', `${YOU} — אחרי האישור: חשבון בנק (SWIFT) או חשבון בדולרים`],
      ],
    },
    awin: {
      network: 'Awin', url: 'https://ui.awin.com/publisher-signup', status: 'draft',
      fields: [
        ['Primary region', 'United States (או United Kingdom) — האזור שבו נקדם מפרסמים, לא מדינת המגורים'],
        ['Account type', 'Company / Business — עוסק מורשה (Sole proprietor)'],
        ['Company name', YOU],
        ['Country of residence / registration', 'Israel'],
        ['VAT / Company number', `${YOU} — מספר עוסק מורשה`],
        ['Promotional types (primary)', 'Content (Blog / Editorial) — primary; Social Media / Influencer — secondary'],
        ['Promotional Space URL', `${domain}`],
        ['Additional social profiles', urls.length > 1 ? urls.slice(1).join(' , ') : 'יתווספו אחרי פתיחת החשבונות ברשתות'],
        ['Promotional space description', promoDescription],
        ['Sectors', 'Electronics, Home & Garden, Telecoms & Accessories, Health & Beauty, Travel accessories'],
        ['Sign-up deposit', 'פיקדון 1 (EUR/GBP/USD) בכרטיס אשראי — מוחזר עם התשלום הראשון. ⚠ תשלום: אתה מבצע אותו בעצמך'],
        ['Payment', 'אחרי האישור: Account → Payment details → Set up Payoneer (תשלום בינלאומי)'],
      ],
    },
  };
  return { profiles, applications, missing, link_in_bio: linkPage, website: domain, research: CHANNEL_RESEARCH };
}

// Which networks accept a website instead of social profiles (researched 2026-11-30).
export const CHANNEL_RESEARCH = [
  { network: 'Awin', website: 'כן — Promotional Space URL הוא כתובת אתר; אפשר להוסיף פרופילים חברתיים', social: 'אפשר, כולל הרשמה דרך Instagram Business מקושר לפייסבוק', source: 'https://success.awin.com/articles/en_US/Knowledge/How-do-I-join-Awin-as-a-Publisher' },
  { network: 'AliExpress Portals', website: 'כן (מדווח)', social: 'כן (מדווח: TikTok/YouTube/Instagram)', source: 'https://uppromote.com/affiliate-program-directory/aliexpress' },
  { network: 'Amazon Associates', website: 'כן — עם תוכן מקורי ועדכני', social: 'כן, אבל בד"כ 500+ עוקבים אורגניים וכתובת פרופיל מדויקת', source: 'https://affiliate-program.amazon.com/help/node/topic/G8TW5AE9XL2VX9VM' },
  { network: 'eBay Partner Network', website: 'כן — בלוג, אתר, רשת חברתית או אפליקציה', social: 'כן', source: 'https://www.ebay.com/help/selling/selling/ebay-partner-network?id=4662' },
  { network: 'impact.com', website: 'כן — מחברים ומאמתים אתר', social: 'כן — מחברים חשבונות; דחייה אפשרית על "Limited reach"', source: 'https://help.impact.com/partner/what-would-you-like-to-learn-about/platform-features/working-with-brands/applying-to-brands/understand-your-marketplace-application-status' },
];

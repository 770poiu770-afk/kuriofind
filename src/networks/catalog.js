// Affiliate network catalog: researched facts, each with a verification level and source.
// verification: 'official' = read on the network's own help/docs; 'third_party' = reported by a third-party
// directory/review; 'unverified' = not found, must be confirmed in the signup form. Researched 2026-11-30.
// Never treat this file as proof of eligibility: actual acceptance is recorded per account in the DB.

export const CATALOG = [
  {
    id: 'aliexpress', name: 'AliExpress Portals', kind: 'retailer', priority: 1,
    signup_url: 'https://portals.aliexpress.com',
    fit: { physical_products: 5, gadgets: 5, short_video: 5, international: 5, note: 'מבחר עצום של גאדג\'טים זולים, מתאים מאוד לוידאו קצר. משלוח לרוב מסין: זמני אספקה ארוכים' },
    israel: { level: 'unverified', note: 'אין רשימת מדינות רשמית. לפי מקורות צד ג\' מקבלים מפרסמים מרוב העולם. יאומת בטופס ההרשמה' },
    requirements: { level: 'third_party', text: 'חשבון AliExpress + ערוץ קידום (אתר/רשת חברתית/אפליקציה). אימות זהות ופרטי מס. בדיקה ידנית', source: 'https://affideck.com/en/networks/aliexpress-portals' },
    payment: { level: 'third_party', methods: ['העברה בנקאית בינלאומית'], threshold: '$16 (מדווח)', fee: '$15 למשיכה (מדווח)', schedule: 'חודשי', source: 'https://diggitymarketing.com/best-affiliate-programs/aliexpress/' },
    commission: { level: 'third_party', text: 'משתנה לפי מוצר/קטגוריה (מדווח 3%–9%). לא כל מוצר מזכה — בודקים ב-linkchecker', source: 'https://affi.io/m/aliexpress' },
    cookie: { level: 'third_party', text: 'מדווח בין 3 ל-30 יום. לא פורסם רשמית', days: null },
    api: { link_generation: 'official_api', product_data: 'official_api', reporting: 'official_api', adapter: 'aliexpress', note: 'Affiliate API: aliexpress.affiliate.link.generate + productdetail.get (דורש App Key/Secret מ-Portals)' },
    ease: 4,
  },
  {
    id: 'amazon_us', name: 'Amazon Associates (US)', kind: 'retailer', priority: 3,
    signup_url: 'https://affiliate-program.amazon.com',
    fit: { physical_products: 5, gadgets: 5, short_video: 5, international: 3, note: 'אמינות קנייה הגבוהה ביותר; קהל אמריקאי. משלוח לישראל לא לכל מוצר' },
    israel: { level: 'third_party', note: 'לפי מקורות צד ג\' מתקבלים שותפים מכל מדינה. יאומת בטופס' },
    requirements: { level: 'official', text: '3 מכירות מזכות תוך 180 יום (לא הזמנות עצמיות). אתר עם תוכן מקורי ועדכני (כלל אצבע 10 פוסטים). רשת חברתית ציבורית, בד"כ 500+ עוקבים אורגניים. אין בדיקה חוזרת אחרי דחייה', source: 'https://affiliate-program.amazon.com/help/node/topic/G8TW5AE9XL2VX9VM' },
    payment: { level: 'official', methods: ['העברה בנקאית (USD/GBP/EUR — שקל לא מופיע)', 'כרטיס מתנה', 'צ\'ק ($15 עמלה)'], threshold: '$10 העברה/כרטיס מתנה, $100 צ\'ק', schedule: 'כ-60 יום אחרי סוף החודש', source: 'https://affiliate-program.amazon.com/help/node/topic/GKDG94FQSRXSJCGK' },
    commission: { level: 'official', text: 'לפי טבלת קטגוריות רשמית (Commission Income Statement)', source: 'https://affiliate-program.amazon.com/help/operating/policies' },
    cookie: { level: 'third_party', text: '24 שעות (מקובל), 90 יום אם הוסף לעגלה', days: 1 },
    api: { link_generation: 'dashboard_only', product_data: 'gated_api', reporting: 'csv', adapter: null, note: 'Creators API רק אחרי 10 מכירות ב-30 יום. עד אז: SiteStripe ידני' },
    ease: 2,
  },
  {
    id: 'awin', name: 'Awin', kind: 'network', priority: 2,
    signup_url: 'https://ui.awin.com/publisher-signup',
    fit: { physical_products: 4, gadgets: 4, short_video: 4, international: 5, note: 'אלפי מותגים, חזק באירופה; כולל AliExpress ומותגי טכנולוגיה' },
    israel: { level: 'third_party', note: 'תשלומים בינלאומיים דרך Payoneer (רשמי, אך ישראל לא מוזכרת במפורש). יאומת בטופס' },
    requirements: { level: 'official', text: 'פיקדון 1 (EUR/GBP/USD) בהרשמה שמוחזר עם התשלום הראשון. כל מפרסם מאשר בנפרד', source: 'https://success.awin.com/articles/en_US/Knowledge/Why-do-I-have-to-pay-the-sign-up-fee' },
    payment: { level: 'official', methods: ['Payoneer (תשלום בינלאומי)'], threshold: '$20 / €20 / £20', schedule: 'לפי סף ותדירות שבוחרים', source: 'https://success.awin.com/articles/en_US/Knowledge/What-are-the-payment-thresholds' },
    commission: { level: 'official', text: 'נקבע לכל מפרסם בנפרד (מוצג בפרופיל התוכנית)', source: null },
    cookie: { level: 'official', text: 'נקבע לכל מפרסם', days: null },
    api: { link_generation: 'official_api', product_data: 'feeds', reporting: 'official_api', adapter: 'awin', note: 'Link Builder API: POST /publishers/{id}/linkbuilder/generate' },
    ease: 4,
  },
  {
    id: 'impact', name: 'impact.com', kind: 'network', priority: 4,
    signup_url: 'https://impact.com',
    fit: { physical_products: 4, gadgets: 4, short_video: 4, international: 4, note: 'מותגים גדולים (טכנולוגיה, לייפסטייל, Walmart וכד\'); כל מותג מאשר בנפרד' },
    israel: { level: 'unverified', note: 'אמצעי התשלום תלויים במדינת הבנק. יאומת בטופס' },
    requirements: { level: 'third_party', text: 'פרופיל עם נכסי מדיה; אישור נפרד לכל מותג', source: null },
    payment: { level: 'official', methods: ['EFT מקומי', 'Wire בינלאומי (עם עמלה)', 'PayPal'], threshold: '$10', schedule: 'כשמגיעים לסף או ביום קבוע (1/15 בחודש)', source: 'https://help.impact.com/en/support/solutions/articles/48001233415' },
    commission: { level: 'official', text: 'בחוזה של כל מותג', source: null },
    cookie: { level: 'official', text: 'בחוזה של כל מותג', days: null },
    api: { link_generation: 'official_api', product_data: 'catalogs', reporting: 'official_api', adapter: 'impact', note: 'POST /Mediapartners/{SID}/Programs/{ProgramId}/TrackingLinks' },
    ease: 3,
  },
  {
    id: 'ebay', name: 'eBay Partner Network', kind: 'retailer', priority: 5,
    signup_url: 'https://partnernetwork.ebay.com',
    fit: { physical_products: 5, gadgets: 4, short_video: 3, international: 4, note: 'מוצרים חדשים ומשומשים; פחות "ויראלי" אבל API מצוין' },
    israel: { level: 'unverified', note: 'לא מצאתי רשימת מדינות רשמית של EPN. יאומת בטופס' },
    requirements: { level: 'unverified', text: 'חשבון eBay + פרטי ערוץ', source: null },
    payment: { level: 'official', methods: ['EFT', 'PayPal'], threshold: 'לא אומת', schedule: 'רווחי מאי משולמים ב-10 ביולי (דוגמה רשמית)', source: 'https://www.ebay.com/sellercenter/growth/ebay-partner-network' },
    commission: { level: 'official', text: 'Rate Card לפי אזור ותת-קטגוריה', source: 'https://partnernetwork.ebay.de/resources/our-partnership' },
    cookie: { level: 'unverified', text: 'לא אומת', days: null },
    api: { link_generation: 'official_api', product_data: 'official_api', reporting: 'official_api', adapter: 'ebay', note: 'Browse API מחזיר itemAffiliateWebUrl עם header של affiliateCampaignId' },
    ease: 4,
  },
  {
    id: 'cj', name: 'CJ Affiliate', kind: 'network', priority: 6,
    signup_url: 'https://www.cj.com',
    fit: { physical_products: 4, gadgets: 4, short_video: 3, international: 3, note: 'מותגים אמריקאים גדולים; אישורים קפדניים יותר' },
    israel: { level: 'third_party', note: 'CJ שותפה של Payoneer לתשלומים בינלאומיים' },
    requirements: { level: 'unverified', text: 'אישור נפרד לכל מפרסם; מפרסמים רבים דורשים אתר עם תנועה', source: null },
    payment: { level: 'third_party', methods: ['Payoneer', 'Direct deposit (US)', 'צ\'ק'], threshold: 'מדווח $50–$100', schedule: 'סביב ה-20 בחודש', source: 'https://pages.payoneer.com/partner/cj-affiliate/' },
    commission: { level: 'official', text: 'בחוזה של כל מפרסם', source: null },
    cookie: { level: 'official', text: 'בחוזה של כל מפרסם', days: null },
    api: { link_generation: 'official_api', product_data: 'official_api', reporting: 'official_api', adapter: null, note: 'Product Search / Link Search API (מתאם יבנה אחרי אישור)' },
    ease: 2,
  },
  {
    id: 'rakuten', name: 'Rakuten Advertising', kind: 'network', priority: 8,
    signup_url: 'https://rakutenadvertising.com',
    fit: { physical_products: 4, gadgets: 3, short_video: 3, international: 3, note: 'מותגי פרימיום/אופנה; אישור קפדני' },
    israel: { level: 'unverified', note: 'לא אומת' },
    requirements: { level: 'unverified', text: 'לא אומת', source: null },
    payment: { level: 'unverified', methods: ['לא אומת'], threshold: 'לא אומת', schedule: 'לא אומת', source: 'https://blog.rakutenadvertising.com/news/rakuten-advertising-publisher-payment-update/' },
    commission: { level: 'official', text: 'בחוזה של כל מפרסם', source: null },
    cookie: { level: 'official', text: 'בחוזה של כל מפרסם', days: null },
    api: { link_generation: 'official_api', product_data: 'feeds', reporting: 'official_api', adapter: null, note: 'Deep Linking API קיים (מתאם יבנה אחרי אישור)' },
    ease: 2,
  },
  {
    id: 'flexoffers', name: 'FlexOffers', kind: 'network', priority: 9,
    signup_url: 'https://www.flexoffers.com',
    fit: { physical_products: 3, gadgets: 3, short_video: 3, international: 3, note: 'מאגר מפרסמים רחב, בעיקר אמריקאי' },
    israel: { level: 'unverified', note: 'לא אומת' },
    requirements: { level: 'unverified', text: 'לא אומת', source: null },
    payment: { level: 'official', methods: ['דרך Tipalti — לפי מדינה'], threshold: 'לא אומת', schedule: 'לא אומת', source: 'https://supportbeta.flexoffers.com/knowledge/tipalti-faqs-and-qualification-requirements-for-advance-payments' },
    commission: { level: 'official', text: 'בחוזה של כל מפרסם', source: null },
    cookie: { level: 'official', text: 'בחוזה של כל מפרסם', days: null },
    api: { link_generation: 'official_api', product_data: 'feeds', reporting: 'official_api', adapter: null, note: 'Deep link API (לא מומש)' },
    ease: 3,
  },
  {
    id: 'admitad', name: 'Admitad', kind: 'network', priority: 7,
    signup_url: 'https://www.admitad.com',
    fit: { physical_products: 4, gadgets: 4, short_video: 4, international: 4, note: 'כולל AliExpress ומותגים בינלאומיים; מקבל תנועה מרשתות חברתיות' },
    israel: { level: 'third_party', note: 'מדווח: מקבל שותפים כמעט מכל העולם' },
    requirements: { level: 'third_party', text: 'רשתות חברתיות (TikTok/Instagram/YouTube) מתקבלות כמקור תנועה', source: 'https://uppromote.com/affiliate-directory/admitad/' },
    payment: { level: 'official', methods: ['תלוי במדינת המס ובסוג הישות; חשבון בנק זמין מכל מדינה (לפי Mitgo)'], threshold: 'מדווח ~$20', schedule: 'רגיל 5–10 ימים / אקספרס 24 שעות', source: 'https://support.mitgo.com/hc/en-us/articles/24006598355345' },
    commission: { level: 'official', text: 'בחוזה של כל מפרסם', source: null },
    cookie: { level: 'official', text: 'בחוזה של כל מפרסם', days: null },
    api: { link_generation: 'official_api', product_data: 'feeds', reporting: 'official_api', adapter: null, note: 'Deeplink API (לא מומש)' },
    ease: 4,
  },
  {
    id: 'clickbank', name: 'ClickBank', kind: 'marketplace', priority: 11,
    signup_url: 'https://www.clickbank.com',
    fit: { physical_products: 1, gadgets: 1, short_video: 2, international: 4, note: 'בעיקר מוצרים דיגיטליים ותוספים; מעט התאמה לגאדג\'טים. דורש זהירות בטענות' },
    israel: { level: 'third_party', note: 'מקבל משווקים מרוב המדינות; Wire למדינות בלי Direct Deposit' },
    requirements: { level: 'third_party', text: 'ללא אישור לרוב המוצרים', source: 'https://uppromote.com/affiliate-directory/clickbank/' },
    payment: { level: 'official', methods: ['Direct Deposit (מדינות נבחרות)', 'Wire', 'צ\'ק'], threshold: 'ברירת מחדל $100 (ניתן $50+); Wire מינימום $50; $5 לכל תשלום', schedule: 'שבועי/דו-שבועי, ימי שישי', source: 'https://intercom.help/clickbank-onboarding/en/articles/10535345' },
    commission: { level: 'official', text: 'נקבע על ידי כל ספק', source: null },
    cookie: { level: 'unverified', text: 'לא אומת', days: null },
    api: { link_generation: 'documented_format', product_data: 'none', reporting: 'official_api', adapter: null, note: 'HopLinks' },
    ease: 5,
  },
  {
    id: 'partnerstack', name: 'PartnerStack', kind: 'network', priority: 10,
    signup_url: 'https://partnerstack.com',
    fit: { physical_products: 0, gadgets: 1, short_video: 2, international: 4, note: 'תוכניות SaaS/תוכנה בלבד — לא מוצרים פיזיים. מתאים לתוכן "כלים שימושיים"' },
    israel: { level: 'official', note: 'תשלום דרך PayPal/Stripe/Airwallex. הזמינות תלויה במדינה' },
    requirements: { level: 'unverified', text: 'אישור לכל תוכנית בנפרד', source: null },
    payment: { level: 'official', methods: ['PayPal', 'Stripe', 'Direct deposit (Airwallex) — מדינות נבחרות'], threshold: 'לא אומת', schedule: 'חודשי', source: 'https://support.partnerstack.com/hc/it/articles/360009377934' },
    commission: { level: 'official', text: 'לכל תוכנית (לרוב חוזר)', source: null },
    cookie: { level: 'official', text: 'לכל תוכנית', days: null },
    api: { link_generation: 'dashboard_only', product_data: 'none', reporting: 'dashboard', adapter: null, note: '' },
    ease: 3,
  },
  {
    id: 'direct', name: 'תוכניות ישירות של מותגים', kind: 'direct', priority: 12,
    signup_url: null,
    fit: { physical_products: 4, gadgets: 4, short_video: 4, international: 3, note: 'מותגי D2C (לרוב דרך Shopify Collabs / Refersion / UpPromote)' },
    israel: { level: 'unverified', note: 'לכל תוכנית בנפרד' },
    requirements: { level: 'unverified', text: 'לכל תוכנית בנפרד', source: null },
    payment: { level: 'unverified', methods: ['לכל תוכנית בנפרד'], threshold: '—', schedule: '—', source: null },
    commission: { level: 'unverified', text: 'לכל תוכנית', source: null }, cookie: { level: 'unverified', text: 'לכל תוכנית', days: null },
    api: { link_generation: 'dashboard_only', product_data: 'none', reporting: 'csv', adapter: null, note: '' },
    ease: 3,
  },
];

// Other legitimate networks worth evaluating later (not yet researched in depth).
export const TO_INVESTIGATE = ['Skimlinks', 'Sovrn Commerce', 'Tradedoubler', 'Partnerize', 'Temu Affiliate', 'TikTok Shop Affiliate (אם יורחב למדינה שלך)', 'Shopify Collabs'];

export const byId = id => CATALOG.find(n => n.id === id);

// Registration priority = Israeli eligibility × product variety for short video × ease of approval × API automation.
export function registrationPlan() {
  const lv = { official: 1, third_party: 0.75, unverified: 0.5 };
  const apiPts = { official_api: 1, documented_format: 0.6, gated_api: 0.4, dashboard_only: 0.3, none: 0 };
  return CATALOG.filter(n => n.id !== 'direct').map(n => {
    const s = 100 * (0.25 * lv[n.israel.level] + 0.3 * ((n.fit.gadgets + n.fit.short_video) / 10) + 0.25 * (n.ease / 5) + 0.2 * (apiPts[n.api.link_generation] ?? 0));
    return { id: n.id, name: n.name, score: Math.round(s), why: [n.fit.note, `קלות אישור: ${n.ease}/5`, `קישורים: ${n.api.link_generation}`, `ישראל: ${n.israel.note}`] };
  }).sort((a, b) => b.score - a.score);
}

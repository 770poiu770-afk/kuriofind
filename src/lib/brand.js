// Kuriofind brand system — single source of truth for app, website, and creatives.
export const BRAND = {
  name: 'Kuriofind',
  handle: 'kuriofind',
  domain: 'kuriofind.com',
  taglineEn: 'Curious finds, worth discovering.',
  taglineHe: 'מוצרים סקרנים ששווה לגלות.',
  colors: {
    ink: '#0A0E1A',      // background
    night: '#121829',    // surfaces
    panel: '#1A2238',    // raised surfaces
    line: '#2A3352',     // borders
    violet: '#7B61FF',   // primary
    coral: '#FF6B4A',    // accent / CTA
    amber: '#FFC23D',    // highlight / spark
    mint: '#2DD4A7',     // success
    red: '#FF4D6D',      // danger
    mist: '#E8ECF7',     // text
    slate: '#8A93AD',    // muted text
  },
  fonts: { display: 'Rubik', body: 'Heebo' },
};

const C = BRAND.colors;

// The mark: a lens (discovery) with a 4-point spark (curiosity) inside, handle pointing down-right.
export function markSvg(size = 512, { bg = true } = {}) {
  const s = size;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.coral}"/></linearGradient>
    <radialGradient id="glow" cx="0.42" cy="0.42" r="0.6"><stop offset="0" stop-color="#ffffff" stop-opacity="0.18"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>
  </defs>
  ${bg ? `<rect width="512" height="512" rx="116" fill="url(#g)"/><rect width="512" height="512" rx="116" fill="url(#glow)"/>` : ''}
  <circle cx="226" cy="222" r="118" fill="none" stroke="${bg ? '#fff' : 'url(#g)'}" stroke-width="44"/>
  <path d="M312 308 L392 388" stroke="${bg ? '#fff' : 'url(#g)'}" stroke-width="52" stroke-linecap="round"/>
  <path d="M226 160 C232 198 248 214 286 222 C248 230 232 246 226 284 C220 246 204 230 166 222 C204 214 220 198 226 160 Z" fill="${C.amber}"/>
</svg>`;
}

export function wordmarkSvg({ width = 1400, height = 360, dark = true } = {}) {
  const text = dark ? C.mist : C.ink;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1400 360">
  ${dark ? `<rect width="1400" height="360" fill="${C.ink}"/>` : ''}
  <g transform="translate(40,40) scale(0.546875)">${markSvg(512).replace(/<\/?svg[^>]*>/g, '')}</g>
  <text x="360" y="232" font-family="Rubik" font-weight="700" font-size="176" letter-spacing="-4" fill="${text}">kurio<tspan fill="${C.coral}">find</tspan></text>
</svg>`;
}

export function profileSvg() { return markSvg(1080); }

export function bannerSvg({ w = 2560, h = 1440 } = {}) {
  // YouTube safe area is the central 1546x423; keep all text inside it.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.ink}"/><stop offset="1" stop-color="#1B1240"/></linearGradient>
    <radialGradient id="r1" cx="0.25" cy="0.3" r="0.5"><stop offset="0" stop-color="${C.violet}" stop-opacity="0.45"/><stop offset="1" stop-color="${C.violet}" stop-opacity="0"/></radialGradient>
    <radialGradient id="r2" cx="0.8" cy="0.75" r="0.45"><stop offset="0" stop-color="${C.coral}" stop-opacity="0.35"/><stop offset="1" stop-color="${C.coral}" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/><rect width="${w}" height="${h}" fill="url(#r1)"/><rect width="${w}" height="${h}" fill="url(#r2)"/>
  ${[...Array(40)].map((_, i) => { const x = (i * 397) % w, y = (i * 211) % h, r = 2 + (i % 4); return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${0.08 + (i % 5) * 0.03}"/>`; }).join('')}
  <g transform="translate(${w / 2 - 760},${h / 2 - 150}) scale(0.5859)">${markSvg(512).replace(/<\/?svg[^>]*>/g, '')}</g>
  <text x="${w / 2 - 420}" y="${h / 2 + 10}" font-family="Rubik" font-weight="700" font-size="150" letter-spacing="-3" fill="${C.mist}">kurio<tspan fill="${C.coral}">find</tspan></text>
  <text x="${w / 2 - 414}" y="${h / 2 + 112}" font-family="Heebo" font-weight="400" font-size="58" fill="${C.slate}">${BRAND.taglineEn}</text>
</svg>`;
}

export function ogSvg(title = BRAND.taglineEn) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.ink}"/><stop offset="1" stop-color="#1B1240"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <g transform="translate(80,80) scale(0.25)">${markSvg(512).replace(/<\/?svg[^>]*>/g, '')}</g>
  <text x="80" y="360" font-family="Rubik" font-weight="700" font-size="84" fill="${C.mist}">kurio<tspan fill="${C.coral}">find</tspan></text>
  <text x="80" y="440" font-family="Heebo" font-size="40" fill="${C.slate}">${title}</text>
</svg>`;
}

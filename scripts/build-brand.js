import fs from 'node:fs';
import { svgToPng } from '../src/lib/render.js';
import { markSvg, wordmarkSvg, bannerSvg, ogSvg, profileSvg } from '../src/lib/brand.js';
const out = 'brand'; fs.mkdirSync(out, { recursive: true });
const items = {
  'logo-mark': [markSvg(512), 1024], 'logo-wordmark-dark': [wordmarkSvg({ dark: true }), 1400],
  'logo-wordmark-light': [wordmarkSvg({ dark: false }), 1400], 'profile-1080': [profileSvg(), 1080],
  'banner-youtube-2560x1440': [bannerSvg(), 2560], 'og-1200x630': [ogSvg(), 1200], 'favicon-64': [markSvg(64), 64],
};
for (const [n, [svg, w]] of Object.entries(items)) { fs.writeFileSync(`${out}/${n}.svg`, svg); fs.writeFileSync(`${out}/${n}.png`, svgToPng(svg, w)); }
console.log('brand assets:', Object.keys(items).length * 2);

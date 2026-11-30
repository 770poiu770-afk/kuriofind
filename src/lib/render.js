// SVG -> PNG rendering with bundled Hebrew-capable fonts (Heebo, Rubik; SIL OFL).
import { Resvg } from '@resvg/resvg-js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FONT_DIR = path.resolve(here, '../../assets/fonts');
const fontFiles = fs.readdirSync(FONT_DIR).filter(f => f.endsWith('.ttf')).map(f => path.join(FONT_DIR, f));

export function svgToPng(svg, width) {
  const r = new Resvg(svg, {
    font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Heebo' },
    fitTo: width ? { mode: 'width', value: width } : { mode: 'original' },
    imageRendering: 0,
  });
  return r.render().asPng();
}

export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Greedy word wrap by approximate glyph width (good enough for Heebo/Rubik).
export function wrap(text, maxChars) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = []; let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxChars && cur) { lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}

export const isHebrew = s => /[֐-׿]/.test(String(s || ''));

// Render in a child process: a native resvg panic aborts the whole process, so isolate it from the server.
import { spawn } from 'node:child_process';
const WORKER = path.join(here, 'render-worker.js');
export function svgToPngIsolated(svg, width, { timeout = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [WORKER, String(width || 0)], { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = []; let err = '';
    const t = setTimeout(() => { p.kill('SIGKILL'); reject(new Error('render timeout')); }, timeout);
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { err += d; });
    p.on('close', code => { clearTimeout(t); code === 0 ? resolve(Buffer.concat(out)) : reject(new Error('render failed: ' + err.slice(0, 300))); });
    p.stdin.end(svg);
  });
}

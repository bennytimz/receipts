// Renders the social cards and touch icon from HTML, in the app's own fonts.
//   node scripts/og.mjs   (writes public/og/*.png and public/apple-touch-icon.png)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const font = (f) => `data:font/woff2;base64,${readFileSync(resolve('public/fonts', f)).toString('base64')}`;
const landing = JSON.parse(readFileSync('src/sample/landing.json', 'utf8'));
const css = `
@font-face{font-family:N;src:url(${font('newsreader.woff2')})}
@font-face{font-family:N;font-style:italic;src:url(${font('newsreader-italic.woff2')})}
@font-face{font-family:S;src:url(${font('plex-sans.woff2')})}
@font-face{font-family:M;src:url(${font('plex-mono-400.woff2')})}
@font-face{font-family:M;font-weight:500;src:url(${font('plex-mono-500.woff2')})}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#FBF8F1;color:#1B1A17;font-family:S;display:grid;
 grid-template-columns:1fr 470px;gap:56px;padding:64px 72px;overflow:hidden;position:relative}
.eye{font:500 18px M;letter-spacing:.14em;text-transform:uppercase;color:#6B675E}
h1{font:400 76px/1.02 N;letter-spacing:-.01em;margin-top:22px}
h1 em{color:#2F7D5B}
.sub{font-size:26px;line-height:1.4;color:#3d3a34;margin-top:26px;max-width:22ch}
.brand{position:absolute;left:72px;bottom:56px;font:400 30px N;display:flex;gap:12px;align-items:center}
.paper{background:#fffdf8;box-shadow:0 24px 60px rgba(27,26,23,.14);padding:34px 34px 40px;font:400 17px/1.5 M;
 align-self:start;margin-top:-8px;position:relative}
.paper:before{content:'';position:absolute;left:-14px;right:-14px;top:-18px;height:14px;background:#1B1A17;border-radius:8px}
.c{text-align:center}.t{font:400 34px N}.k{font-size:13px;letter-spacing:.12em;text-transform:uppercase;margin-top:6px}
hr{border:0;border-top:1.5px dashed #cfc6b3;margin:18px 0}
.l{display:grid;grid-template-columns:22px 1fr;gap:10px;margin:10px 0}
.ok{width:20px;height:20px;border:2px solid #2F7D5B;border-radius:50%;margin-top:3px;position:relative}
.ok:after{content:'';position:absolute;left:5px;top:2px;width:5px;height:9px;border:solid #2F7D5B;border-width:0 2px 2px 0;transform:rotate(45deg)}
.cut{color:#9b968b;text-decoration:line-through;text-decoration-color:#C8432B;text-decoration-thickness:2px}
.x{color:#C8432B;font-size:20px;line-height:1.2}
.stamp{display:inline-block;margin-top:16px;border:2.5px solid #C8432B;color:#C8432B;padding:4px 14px;border-radius:6px;
 font:500 15px M;letter-spacing:.14em;transform:rotate(-4deg)}`;

const logo = `<svg width="30" height="34" viewBox="0 0 24 28"><path d="M3 2h18v24l-3-2-3 2-3-2-3 2-3-2-3 2z" fill="none" stroke="#1B1A17" stroke-width="2" stroke-linejoin="round"/><path d="m8 13 3 3 5-6" fill="none" stroke="#2F7D5B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const lines = landing.lines
  .slice(0, 3)
  .map((l) => `<div class="l"><span class="ok"></span><span>${l.text ?? l}</span></div>`)
  .join('');

const card = (headline, sub, extra = '') => `<!doctype html><html><head><style>${css}</style></head><body>
<div><p class="eye">Year in review · 2026</p><h1>${headline}</h1><p class="sub">${sub}</p></div>
<div class="paper"><div class="c"><div class="t">Receipts</div><div class="k">Sam Okafor · Platform engineer</div></div><hr>
${lines}${extra}<div class="c"><span class="stamp">VERIFIED · 2026</span></div></div>
<div class="brand">${logo} Receipts</div></body></html>`;

const pages = {
  'public/og/landing.png': card(
    'Forgot what you did this year? <em>Receipts remembers.</em>',
    'Your year in review, with proof for every line.',
  ),
  'public/og/sample.png': card(
    'Sam’s year, <em>with receipts.</em>',
    'Every number counted. Every line checked. Anything unproven, cut.',
    `<div class="l"><span class="x">✕</span><span class="cut">I reviewed 73 pull requests.</span></div>`,
  ),
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [file, html] of Object.entries(pages)) {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, type: 'png' });
  console.log('wrote', file);
}
await page.setViewportSize({ width: 180, height: 180 });
await page.setContent(
  `<body style="margin:0;width:180px;height:180px;background:#FBF8F1;display:grid;place-items:center">${logo.replace('width="30" height="34"', 'width="108" height="124"')}</body>`,
);
await page.screenshot({ path: 'public/apple-touch-icon.png' });
console.log('wrote public/apple-touch-icon.png');
await browser.close();

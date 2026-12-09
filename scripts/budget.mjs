// Performance budget, from the built files: what a first visit to / downloads.
//   First visit (HTML, CSS, JS, preloaded fonts, landing page): under 400 KB.
//   Landing JavaScript, gzipped: under 90 KB.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = 'dist';
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const refs = new Set(
  [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.endsWith('.png')),
);
for (const f of readdirSync(join(dist, 'assets'))) if (/^Landing[-.]/.test(f)) refs.add(`/assets/${f}`);

// Follow static imports from the entry and the landing chunk.
const queue = [...refs].filter((u) => u.endsWith('.js'));
while (queue.length) {
  const u = queue.pop();
  const src = readFileSync(join(dist, u), 'utf8');
  for (const m of src.matchAll(/(?:from|import)\s*"\.\/([\w.-]+\.js)"/g)) {
    const dep = `/assets/${m[1]}`;
    if (!refs.has(dep)) (refs.add(dep), queue.push(dep));
  }
}

let total = readFileSync(join(dist, 'index.html')).length;
let js = 0;
const rows = [];
for (const u of refs) {
  const buf = readFileSync(join(dist, u));
  const wire = /\.(woff2|png)$/.test(u) ? buf.length : gzipSync(buf, { level: 9 }).length;
  total += wire;
  if (u.endsWith('.js')) js += wire;
  rows.push([u, wire]);
}
rows.sort((a, b) => b[1] - a[1]);
for (const [u, n] of rows) console.log(`${(n / 1024).toFixed(1).padStart(7)} KB  ${u}`);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
console.log(`\nFirst visit: ${kb(total)} (budget 400 KB)\nLanding JS (gzip): ${kb(js)} (budget 90 KB)`);
if (total > 400 * 1024 || js > 90 * 1024) {
  console.error('Over budget.');
  process.exit(1);
}

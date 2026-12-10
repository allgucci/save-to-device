// Assembles the static demo site (served locally by demo/serve.mjs and deployed to GitHub Pages).
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const site = new URL('site/', root);
fs.rmSync(site, { recursive: true, force: true });
fs.mkdirSync(new URL('dist/', site), { recursive: true });
fs.mkdirSync(new URL('media/', site), { recursive: true });
for (const f of ['index.html', 'demo.js', 'manifest.webmanifest', 'icon-192.png']) fs.copyFileSync(new URL(`demo/${f}`, root), new URL(f, site));
for (const f of fs.readdirSync(new URL('dist/', root))) if (f.endsWith('.js')) fs.copyFileSync(new URL(`dist/${f}`, root), new URL(`dist/${f}`, site));
for (const f of fs.readdirSync(new URL('demo/media/', root))) fs.copyFileSync(new URL(`demo/media/${f}`, root), new URL(`media/${f}`, site));
fs.writeFileSync(new URL('.nojekyll', site), '');
console.log(`site/ assembled: ${fs.readdirSync(site, { recursive: true }).length} entries`);

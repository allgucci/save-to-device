// Publication readiness checks: package contents, entry points, types, and Node/SSR-safe import.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const npmCli = process.env.npm_execpath;
const pack = JSON.parse(
  npmCli ? execFileSync(process.execPath, [npmCli, 'pack', '--dry-run', '--json'], { encoding: 'utf8' }) : execFileSync('npm', ['pack', '--dry-run', '--json'], { encoding: 'utf8', shell: true }),
)[0];
const files = pack.files.map((f) => f.path);
const problems = [];

for (const required of ['LICENSE', 'README.md', 'CHANGELOG.md', 'package.json', 'dist/index.js', 'dist/index.d.ts', 'dist/react.js', 'dist/react.d.ts']) {
  if (!files.includes(required)) problems.push(`missing from package: ${required}`);
}
for (const f of files) {
  if (/^(test|browser-test|demo|scripts|node_modules|docs)\//.test(f) || /\.(pem|tgz|env)$/.test(f)) problems.push(`should not be published: ${f}`);
}
for (const [entry, target] of Object.entries(pkg.exports)) {
  const paths = typeof target === 'string' ? [target] : Object.values(target);
  for (const p of paths) if (!files.includes(p.replace(/^\.\//, ''))) problems.push(`export ${entry} -> ${p} not in package`);
}
if (Object.keys(pkg.dependencies ?? {}).length) problems.push(`runtime dependencies present: ${Object.keys(pkg.dependencies)}`);
if (pkg.license !== 'MIT') problems.push('license must be MIT');

// Importing must not touch browser globals (server-side rendering).
const core = await import(new URL('../dist/index.js', import.meta.url));
const caps = core.detectCapabilities();
if (typeof core.createMediaSaver !== 'function' || !caps.platform) problems.push('core import failed in Node');
const react = await import(new URL('../dist/react.js', import.meta.url));
if (typeof react.useMediaSaver !== 'function') problems.push('react entry import failed');

console.log(`package ${pack.name}@${pack.version}: ${files.length} files, ${pack.size} bytes packed, ${pack.unpackedSize} unpacked`);
console.log(`private: ${pkg.private === true} (remove "private" only when publication is approved)`);
if (problems.length) {
  console.error(problems.map((p) => ` - ${p}`).join('\n'));
  process.exit(1);
}
console.log('package checks passed');

// Simulated browser tests: real browser engines (Chromium, WebKit, Firefox) driven by Playwright, with device
// emulation for iPhone and Android. These are NOT real-device tests: emulation changes the user agent, viewport and
// touch support, but the operating system's share sheet does not exist here, so `navigator.share` is replaced by a
// recording stub that behaves like browsers do (it rejects with NotAllowedError when the tap has expired, using the
// engine's real `navigator.userActivation` state). See docs/testing.md.
//
//   npm run test:browser            (all installed engines; `npx playwright install` adds missing ones)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { chromium, devices, firefox, webkit } from 'playwright';
import { startDemoServer } from '../demo/serve.mjs';

const SAMPLE = fs.readFileSync(new URL('../demo/media/sample.mp4', import.meta.url));
const SAMPLE_SHA = createHash('sha256').update(SAMPLE).digest('hex');

const PROJECTS = [
  { name: 'Chromium desktop', engine: chromium, launch: { channel: 'chromium' }, platform: 'desktop', expectMethod: 'download' },
  { name: 'Chromium + Android emulation (Pixel 7)', engine: chromium, launch: { channel: 'chromium' }, device: devices['Pixel 7'], platform: 'android', stubShare: true, expectMethod: 'share', activationWindowMs: 5000 },
  { name: 'WebKit + iPhone emulation (iPhone 15)', engine: webkit, device: devices['iPhone 15'], platform: 'ios', stubShare: true, expectMethod: 'share' },
  { name: 'WebKit desktop', engine: webkit, platform: 'desktop', expectMethod: 'download' },
  { name: 'Firefox desktop', engine: firefox, platform: 'desktop', expectMethod: 'download' },
];

/** Recording share sheet: mimics a browser that can share video and image files and requires an active gesture. */
const SHARE_STUB = `
  window.__shares = [];
  Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d) => !!d && (!d.files || d.files.every((f) => /^(video|image)\\//.test(f.type))) });
  Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => {
    const active = navigator.userActivation ? navigator.userActivation.isActive : null;
    const f = data.files && data.files[0];
    const digest = f ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('') : null;
    window.__shares.push({ active, keys: Object.keys(data).sort(), name: f && f.name, type: f && f.type, size: f && f.size, sha: digest });
    if (active === false) throw new DOMException('Must be handling a user gesture', 'NotAllowedError');
  } });
`;

const results = [];
let failures = 0;
function check(project, name, ok, detail = '') {
  results.push({ project, test: name, result: ok ? 'pass' : 'FAIL', detail });
  if (!ok) failures++;
}

const server = await startDemoServer();
const mediaRequests = () => server.requests.get('/media/sample.mp4') ?? 0;

for (const p of PROJECTS) {
  let browser;
  try {
    browser = await p.engine.launch(p.launch ?? {});
  } catch (err) {
    // STRICT=1 (CI) treats a missing engine as a failure instead of a skip.
    results.push({ project: p.name, test: '(launch)', result: process.env.STRICT ? 'FAIL' : 'skipped', detail: `engine not installed: ${String(err.message).split('\n')[0]}` });
    if (process.env.STRICT) failures++;
    continue;
  }
  // The engine's own values first, in a page without the share stub.
  {
    const native = await browser.newContext({ ...(p.device ?? {}) });
    const np = await native.newPage();
    await np.goto(server.url + '/');
    await np.waitForFunction(() => window.__capabilities);
    const c = await np.evaluate(() => window.__capabilities);
    results.push({
      project: p.name,
      test: 'native engine capabilities (no stub)',
      result: 'info',
      detail: `share=${c.shareApi} canShare(video/mp4)=${c.canShareVideo} canShare(image/jpeg)=${c.canShareImage} a[download]=${c.anchorDownload} showSaveFilePicker=${c.saveFilePicker} userActivation=${c.userActivationApi} deviceMemory=${c.deviceMemoryGb ?? '-'}`,
    });
    await native.close();
  }
  const context = await browser.newContext({ ...(p.device ?? {}), acceptDownloads: true });
  if (p.stubShare) await context.addInitScript(SHARE_STUB);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    // 1. Loads as an ES module and detects the environment.
    server.requests.clear();
    await page.goto(server.url + '/');
    await page.waitForFunction(() => window.__capabilities);
    const caps = await page.evaluate(() => window.__capabilities);
    const method = await page.evaluate(() => window.__demoLog.find((l) => l.startsWith('method:')));
    check(p.name, p.stubShare ? 'module loads, platform detected (share stubbed)' : 'module loads, platform detected', caps.platform === p.platform && errors.length === 0, `platform=${caps.platform} shareApi=${caps.shareApi} canShareVideo=${caps.canShareVideo} download=${caps.anchorDownload} picker=${caps.saveFilePicker} userActivation=${caps.userActivationApi}`);
    check(p.name, 'save method chosen', method === `method: ${p.expectMethod}`, method);

    // 2. Automatic loading with progress; preview from memory; single transfer.
    await page.waitForFunction(() => document.body.dataset.state === 'ready', null, { timeout: 15000 });
    const previewSrc = await page.evaluate(() => document.querySelector('#preview video')?.getAttribute('src'));
    check(p.name, 'preview uses the in-memory file (blob: URL)', !!previewSrc?.startsWith('blob:'), previewSrc ?? 'none');

    // 3. Save.
    if (p.expectMethod === 'download') {
      const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
      const path = await download.path();
      const bytes = fs.readFileSync(path);
      const sha = createHash('sha256').update(bytes).digest('hex');
      check(p.name, 'download: file name and bytes', download.suggestedFilename() === 'save-to-device-sample.mp4' && sha === SAMPLE_SHA, `${download.suggestedFilename()} ${bytes.length} bytes`);
    } else {
      await page.click('#save');
      await page.waitForFunction(() => document.body.dataset.outcome);
      const outcome = await page.evaluate(() => document.body.dataset.outcome);
      const share = await page.evaluate(() => window.__shares[0]);
      check(p.name, 'share (preloaded): one tap, gesture active, exact file', outcome === 'shared' && share?.active !== false && share?.sha === SAMPLE_SHA && share?.type === 'video/mp4' && JSON.stringify(share?.keys) === '["files","title"]', `outcome=${outcome} active=${share?.active} type=${share?.type} size=${share?.size} keys=${share?.keys}`);
    }
    check(p.name, 'single transfer (preview + save used one request)', mediaRequests() === 1, `requests=${mediaRequests()}`);

    // 4. Share when the file is NOT loaded before the tap and loading outlasts the gesture.
    if (p.stubShare) {
      const tapResults = await page.evaluate(async () => {
        const { createMediaSaver } = await import('./dist/index.js');
        window.__shares.length = 0;
        const make = (q) => createMediaSaver({ url: '/media/sample.mp4' + q, fileName: 'late.mp4', mimeType: 'video/mp4' });
        const btn = document.createElement('button');
        btn.id = 'late';
        btn.textContent = 'late';
        document.body.append(btn);
        window.__late = { slow: make('?wait=6000'), fast: make('?x=1'), outcomes: [] };
        btn.addEventListener('click', () => {
          const s = window.__late[btn.dataset.which];
          s.save().then((r) => window.__late.outcomes.push(`${btn.dataset.which}:${r.outcome}`));
        });
        return true;
      });
      void tapResults;
      const tap = async (which, expectedCount) => {
        await page.evaluate((w) => (document.getElementById('late').dataset.which = w), which);
        await page.click('#late');
        await page.waitForFunction((n) => window.__late.outcomes.length >= n, expectedCount, { timeout: 20000 });
      };
      await tap('slow', 1);
      await tap('slow', 2);
      const slow = await page.evaluate(() => window.__late.outcomes.slice(0, 2));
      check(p.name, 'gesture expired during a 6 s load -> needs another tap, then shared', slow[0] === 'slow:needs-another-tap' && slow[1] === 'slow:shared', slow.join(', '));
      await tap('fast', 3);
      const fast = await page.evaluate(() => window.__late.outcomes[2]);
      // Informational: whether a quick load still fits inside this engine's activation window.
      results.push({ project: p.name, test: 'quick load (0.36 MB, localhost) inside the gesture', result: 'info', detail: fast });

      // 5. The demo's own controls, as a tester uses them on a phone: auto-load off + "slow network".
      await page.evaluate(() => {
        delete document.body.dataset.outcome;
        window.__shares.length = 0;
      });
      await page.uncheck('#auto');
      await page.check('#slow');
      await page.click('#save');
      await page.waitForFunction(() => document.body.dataset.outcome, null, { timeout: 20000 });
      const first = await page.evaluate(() => [document.body.dataset.outcome, document.getElementById('message').textContent]);
      await page.evaluate(() => delete document.body.dataset.outcome);
      await page.click('#save');
      await page.waitForFunction(() => document.body.dataset.outcome, null, { timeout: 20000 });
      const second = await page.evaluate(() => document.body.dataset.outcome);
      check(p.name, 'demo "slow network": first tap asks for another, second shares', first[0] === 'needs-another-tap' && /tap Save again/.test(first[1]) && second === 'shared', `${first[0]} ("${first[1]}") -> ${second}`);
      const [, copied] = await Promise.all([context.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => undefined), page.click('#report')]);
      void copied;
      const reported = await page.evaluate(() => document.getElementById('message').textContent);
      check(p.name, 'demo test report is produced locally', /report/i.test(reported), reported);
    }
  } catch (err) {
    check(p.name, '(unexpected error)', false, String(err.message).split('\n')[0]);
  } finally {
    await browser.close();
  }
}
await server.close();

const versions = { playwright: JSON.parse(fs.readFileSync(new URL('../node_modules/playwright/package.json', import.meta.url), 'utf8')).version };
fs.writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ date: new Date().toISOString(), versions, results }, null, 2));
console.table(results);
if (failures) {
  console.error(`${failures} simulated browser check(s) failed`);
  process.exit(1);
}
console.log('All simulated browser checks passed (no real devices involved).');

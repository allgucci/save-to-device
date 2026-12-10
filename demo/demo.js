import { autoPrepareLimit, chooseSaveMethod, createMediaSaver, describeSaveResult, detectCapabilities } from './dist/index.js';

const $ = (id) => document.getElementById(id);
const caps = detectCapabilities();
const MEDIA = {
  video: { url: './media/sample.mp4', fileName: 'save-to-device-sample.mp4', mimeType: 'video/mp4', expectedBytes: 360648 },
  image: { url: './media/sample.jpg', fileName: 'save-to-device-sample.jpg', mimeType: 'image/jpeg', expectedBytes: 46385 },
};
/** "Slow network": the response is held back for 6 seconds, longer than browsers keep a tap active. */
const SLOW_DELAY_MS = 6000;
const slowFetch = (input, init) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => fetch(input, init).then(resolve, reject), SLOW_DELAY_MS);
    init?.signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

const events = [];
function log(text) {
  const line = `${new Date().toLocaleTimeString()}  ${text}`;
  events.push(line);
  $('log').textContent = `${line}\n${$('log').textContent}`;
  (window.__demoLog ??= []).push(text);
}

function capabilityRows() {
  return [
    ['Platform', caps.platform],
    ['Installed app (standalone)', caps.standalone],
    ['Secure context', caps.secureContext],
    ['In-app browser', caps.inAppBrowser ?? 'no'],
    ['navigator.share', caps.shareApi],
    ['Can share video/mp4', caps.canShareFiles('video/mp4')],
    ['Can share image/jpeg', caps.canShareFiles('image/jpeg')],
    ['<a download>', caps.anchorDownload],
    ['Save dialog (showSaveFilePicker)', caps.saveFilePicker],
    ['navigator.userActivation', caps.userActivationApi],
    ['Device memory', caps.deviceMemoryGb === undefined ? 'not reported' : `${caps.deviceMemoryGb} GB`],
    ['Data Saver', caps.saveData],
    ['Method for video/mp4', chooseSaveMethod(caps, { mimeType: 'video/mp4' })],
  ];
}

function renderCapabilities() {
  $('caps').replaceChildren(
    ...capabilityRows().map(([k, v]) => {
      const tr = document.createElement('tr');
      const a = document.createElement('td');
      const b = document.createElement('td');
      a.textContent = k;
      b.textContent = String(v);
      tr.append(a, b);
      return tr;
    }),
  );
  $('secure-note').hidden = caps.secureContext;
  window.__capabilities = { ...caps, canShareVideo: caps.canShareFiles('video/mp4'), canShareImage: caps.canShareFiles('image/jpeg') };
}

let saver;
let unsubscribe;

function build() {
  unsubscribe?.();
  saver?.release();
  const media = MEDIA[$('media').value];
  saver = createMediaSaver({
    ...media,
    ...($('slow').checked ? { fetch: slowFetch } : {}),
    fetchInit: { cache: 'no-store' },
    allowFilePicker: $('picker').checked,
    shareOnDesktop: $('desktop-share').checked,
    shareTitle: 'save-to-device sample',
  });
  unsubscribe = saver.subscribe(render);
  log(`${$('media').value}: method ${saver.method}${$('slow').checked ? ' (slow network)' : ''}`);
  (window.__demoLog ??= []).push(`method: ${saver.method}`);
  $('message').textContent = '';
  render();
  const limit = autoPrepareLimit(50 * 1024 * 1024, caps);
  if ($('auto').checked && saver.method !== 'none' && limit !== null && media.expectedBytes <= limit) {
    saver.prepare().catch((e) => log(`load failed: ${e.code ?? e.message}`));
  }
}

function render() {
  const state = saver.getState();
  const progress = $('progress');
  progress.hidden = state.status !== 'loading';
  if (state.status === 'loading') {
    progress.max = state.total ?? 1;
    progress.value = state.loaded;
  }
  $('prepare').disabled = state.status === 'loading' || state.status === 'ready' || saver.method === 'none';
  $('save').disabled = saver.method === 'none';
  $('state').textContent = state.status === 'loading' ? `Loading… ${Math.round((state.loaded / (state.total || 1)) * 100)}%` : state.status === 'ready' ? 'Ready - one tap saves' : state.status === 'error' ? `Could not load (${state.error.code})` : 'Not loaded';
  document.body.dataset.state = state.status;
  const preview = $('preview');
  if (state.status === 'ready') {
    const url = saver.getObjectUrl();
    if (preview.dataset.src !== url) {
      const el = document.createElement(state.file.type.startsWith('video/') ? 'video' : 'img');
      el.src = url;
      if (el.tagName === 'VIDEO') {
        el.controls = true;
        el.playsInline = true;
        el.preload = 'metadata';
      } else {
        el.alt = 'Sample image';
      }
      preview.replaceChildren(el);
      preview.dataset.src = url;
    }
  } else if (preview.dataset.src) {
    preview.replaceChildren();
    delete preview.dataset.src;
  }
}

$('save').addEventListener('click', () => {
  // Called directly in the click handler: if the file is loaded, the share sheet opens within this tap.
  const started = performance.now();
  saver.save().then((result) => {
    const message = describeSaveResult(result, caps.platform);
    $('message').textContent = message ?? '';
    const err = result.error ? ` [${result.error.name ?? result.error.code ?? result.error}]` : '';
    log(`save -> ${result.outcome} via ${result.method} after ${Math.round(performance.now() - started)} ms${err}`);
    document.body.dataset.outcome = result.outcome;
  });
});
$('prepare').addEventListener('click', () => saver.prepare().catch((e) => log(`load failed: ${e.code ?? e.message}`)));
$('release').addEventListener('click', () => {
  saver.release();
  $('message').textContent = '';
  log('released');
});
$('report').addEventListener('click', async () => {
  // Stays on the device until you paste it somewhere; nothing is uploaded.
  const report = [
    'save-to-device demo report',
    `time: ${new Date().toISOString()}`,
    `page: ${location.origin}${location.pathname}`,
    `user agent: ${navigator.userAgent}`,
    ...capabilityRows().map(([k, v]) => `${k}: ${v}`),
    'events (oldest first):',
    ...events,
  ].join('\n');
  try {
    await navigator.clipboard.writeText(report);
    $('message').textContent = 'Test report copied. Paste it into your notes or a message.';
  } catch {
    $('report-text').hidden = false;
    $('report-text').value = report;
    $('message').textContent = 'Copy the report from the box below.';
  }
});
for (const id of ['media', 'auto', 'slow', 'picker', 'desktop-share']) $(id).addEventListener('change', build);

renderCapabilities();
build();

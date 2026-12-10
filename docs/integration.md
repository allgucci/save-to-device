# Integration guide

## 1. Plain JavaScript, one button

```html
<video id="preview" controls playsinline></video>
<button id="save">Save video</button>
<p id="status" role="status"></p>
<script type="module">
  import { createMediaSaver, describeSaveResult } from 'save-to-device';

  const saver = createMediaSaver({ url: '/media/clip.mp4', fileName: 'clip.mp4', mimeType: 'video/mp4' });
  saver.prepare().then(() => (document.getElementById('preview').src = saver.getObjectUrl()));

  document.getElementById('save').addEventListener('click', async () => {
    const result = await saver.save();
    document.getElementById('status').textContent = describeSaveResult(result, saver.capabilities.platform) ?? '';
  });
  addEventListener('pagehide', () => saver.release());
</script>
```

## 2. Load only on demand (large files)

Loading puts the whole file in memory. For large files, load when the user asks, and handle the second tap:

```js
import { autoPrepareLimit, createMediaSaver } from 'save-to-device';

const saver = createMediaSaver({ url, fileName, mimeType: 'video/mp4', expectedBytes: size, maxBytes: 500e6 });
const limit = autoPrepareLimit(100e6, saver.capabilities);   // null under Data Saver; ≤ 50 MB on ≤ 2 GB devices
if (limit !== null && size <= limit) saver.prepare();

saver.subscribe(() => {
  const s = saver.getState();
  if (s.status === 'loading') progress.value = s.total ? s.loaded / s.total : 0;
});

button.onclick = async () => {
  const r = await saver.save();
  if (r.outcome === 'needs-another-tap') button.textContent = 'Tap again to save';
};
```

## 3. Authenticated or signed URLs

```js
createMediaSaver({
  url: signedUrl,                                     // short-lived signed URL: no credentials needed
  fileName: 'report.mp4',
  mimeType: 'video/mp4',
  fetchInit: { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' },
});

createMediaSaver({
  url: '/api/files/42',
  fileName: 'clip.mp4',
  mimeType: 'video/mp4',
  fetchInit: { headers: { Authorization: `Bearer ${token}` } },
});
```

## 4. Images

```js
createMediaSaver({ url: '/photos/1.jpg', fileName: 'photo.jpg', mimeType: 'image/jpeg' });
// iOS offers "Save Image"; Android offers Photos/gallery apps.
```

## 5. Desktop "Save as" dialog (Chromium)

```js
const saver = createMediaSaver({ url, fileName: 'clip.mp4', mimeType: 'video/mp4', allowFilePicker: true });
// On desktop Chromium: method === 'file-picker'; save() opens the dialog first, then loads and writes the file.
```

## 6. Lower-level building blocks

```js
import { detectCapabilities, chooseSaveMethod, loadFile, shareFile, downloadFile } from 'save-to-device';

const caps = detectCapabilities();
if (caps.inAppBrowser) showHint('For the best result, open this page in Safari/Chrome.');

const file = await loadFile(url, { mimeType: 'video/mp4', onProgress: ({ loaded, total }) => {} });
button.onclick = async () => {
  if (chooseSaveMethod(caps, { mimeType: file.type }) === 'share') {
    const { outcome } = await shareFile(file, { title: 'My clip' });
  } else {
    downloadFile(file, file.name);
  }
};
```

## 7. Translating messages

```js
describeSaveResult(result, platform, {
  'shared.ios': 'Hoja de compartir completada. Si elegiste «Guardar vídeo», está en Fotos.',
  'download-started': 'Descarga iniciada.',
  failed: 'No se pudo guardar.',
});
```

## Rules that matter

- **Call `save()` directly in the click/tap handler**, with no `await` before it. When the file is already loaded, the share sheet opens within the same gesture.
- **Only send files (and optionally a title)** to the share sheet. The library never adds `text` or `url`, which can make some targets treat the share as a message.
- **Give the right MIME type.** `canShare` decides per type; `video/mp4` (H.264/HEVC + AAC) and `image/jpeg` are the safest choices for Photos.
- **Never claim "Saved to Photos".** Browsers do not report it. Use the default messages or equally careful wording.
- **Release** savers you no longer need (`release()`, or let the React hook do it) to free memory and object URLs.
- **CSP:** previews from memory need `media-src blob:` (videos) or `img-src blob:` (images).

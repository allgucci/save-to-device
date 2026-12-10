# save-to-device

[![CI](https://github.com/allgucci/save-to-device/actions/workflows/ci.yml/badge.svg)](https://github.com/allgucci/save-to-device/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

> **Pre-release.** Not yet on npm, and not yet tested on physical phones - see [Status](#status). **[Try the demo](https://allgucci.github.io/save-to-device/)** on your phone.

Save media from a web app or PWA **to the phone**: on iPhone and Android the native share sheet opens with the actual file (iOS offers **Save Video / Save Image** to Photos; Android offers Photos, Files and other apps); everywhere else the file is downloaded. Capability detection, one-tap timing, memory limits and honest result messages are handled for you.

- **No runtime dependencies**; about 7 KB gzipped (25 KB unminified with comments); TypeScript types included; tree-shakeable ES modules.
- Framework-agnostic core plus an optional React hook (`save-to-device/react`).
- Extracted from [DownloadPunk](https://github.com/allgucci/downloadpunk-oss), where the same approach saves videos on iPhone and Android.
- MIT licensed.

## Why

Web pages cannot write to the iPhone photo library, and `<a download>` puts videos in the Files app, not Photos. The Web Share API with files is the way to reach "Save Video" - but it has sharp edges:

| Problem | What this library does |
| --- | --- |
| The share sheet only opens during the user's tap. If the file is still downloading when the tap ends, iOS refuses (`NotAllowedError`). | Loads the file **before** the tap (optionally automatically), calls `navigator.share` synchronously inside the tap, and when the gesture still expires, returns `needs-another-tap` - the second tap works because the file is ready. |
| Support differs by browser, file type and app: Firefox for Android cannot share files; in-app browsers (Instagram, Facebook on Android) have no Web Share at all. | Asks the browser itself (`navigator.canShare` with a probe file of the real type) and falls back to a download. |
| Previews and saving often download the same video twice. | The loaded `File` doubles as the preview source via one object URL; one transfer. |
| Large files on low-memory phones; users on Data Saver. | `autoPrepareLimit` lowers or disables automatic loading using `navigator.deviceMemory` / `saveData` where available. |
| Apps tell users "Saved to Photos" when they cannot know that. | Outcomes and default messages only claim what the browser reports. |
| `<a download>` ignores cross-origin URLs and (Firefox Android) file names. | Downloads always use an in-memory `blob:` URL. |

## Install

```bash
npm install save-to-device   # not yet published - see Status
```

## Quick start

```js
import { createMediaSaver, describeSaveResult } from 'save-to-device';

const saver = createMediaSaver({
  url: '/media/clip.mp4',        // same-origin, or cross-origin with CORS
  fileName: 'clip.mp4',
  mimeType: 'video/mp4',
  maxBytes: 300 * 1024 * 1024,   // refuse anything larger
});

// Load ahead of the tap so one tap is enough (or call it from a "Load" button).
saver.prepare();
saver.subscribe(() => console.log(saver.getState()));   // loading progress, ready, error

// Optional: preview the same bytes without a second download.
saver.prepare().then(() => (video.src = saver.getObjectUrl()));

saveButton.addEventListener('click', async () => {
  const result = await saver.save();           // call directly in the click handler
  status.textContent = describeSaveResult(result, saver.capabilities.platform) ?? '';
});

// When the page/component goes away:
saver.release();                                // aborts loading, revokes the object URL
```

`save()` resolves with `{ outcome, method }`:

| `outcome` | Meaning |
| --- | --- |
| `shared` | The share sheet completed. The browser does not say which action was chosen, so this does **not** prove the file is in Photos. |
| `cancelled` | The user closed the share sheet or the save dialog. |
| `needs-another-tap` | The tap expired while the file was loading; the file is ready now - ask for another tap. |
| `download-started` | The browser's download manager took the file (completion is never reported). |
| `saved` | Written to the location picked in the "Save as" dialog (opt-in `allowFilePicker`). |
| `unsupported` | No way to save here. |
| `failed` | Loading or saving failed; `error` holds a `MediaSaveError` (`http-error`, `too-large`, `network`, `aborted`) or the browser error. |

### React

```tsx
import { useMediaSaver } from 'save-to-device/react';
import { describeSaveResult } from 'save-to-device';

function SaveVideo({ url, size }: { url: string; size: number }) {
  const { state, save, objectUrl, capabilities } = useMediaSaver({
    url,
    fileName: 'clip.mp4',
    mimeType: 'video/mp4',
    expectedBytes: size,
    autoPrepareMaxBytes: 150 * 1024 * 1024,   // load automatically up to 150 MB (less on low-memory phones)
  });
  const [message, setMessage] = useState('');
  return (
    <>
      {objectUrl && <video src={objectUrl} controls playsInline />}
      {state.status === 'loading' && <progress value={state.loaded} max={state.total} />}
      <button onClick={async () => setMessage(describeSaveResult(await save(), capabilities!.platform) ?? '')}>Save video</button>
      <p role="status">{message}</p>
    </>
  );
}
```

More examples (vanilla, authenticated URLs, images, the save dialog, server headers): **[docs/integration.md](docs/integration.md)**. Full reference: **[docs/api.md](docs/api.md)**.

## API

| Export | Purpose |
| --- | --- |
| `createMediaSaver(options)` | One file: detection, loading, saving, preview URL, cleanup. |
| `detectCapabilities(env?)` | Platform, standalone mode, secure context, in-app browser, Web Share / `canShare` per type, `<a download>`, `showSaveFilePicker`, memory and Data Saver hints. |
| `chooseSaveMethod(caps, { mimeType, shareOnDesktop?, allowFilePicker? })` | `share` \| `download` \| `file-picker` \| `none`. Desktop downloads by default. |
| `loadFile(url, options)` | Streams a URL into a `File` with progress, size limit, abort and name/type detection. |
| `shareFile(file, { title })` | Opens the share sheet; maps browser errors to outcomes. |
| `downloadFile(file, name)` | Download through a temporary `blob:` URL. |
| `pickSaveTarget(name, type)` | "Save as" dialog (Chromium). |
| `autoPrepareLimit(bytes, caps)` | How much to load automatically on this device. |
| `describeSaveResult(result, platform, overrides?)` | Honest default English messages; pass overrides to translate. |
| `canShareFileType`, `detectPlatform`, `detectInAppBrowser`, `sanitizeFileName`, `MediaSaveError` | Building blocks. |

Every function that touches browser globals accepts an optional `env` (`{ navigator, window, document }`), which makes server-side rendering and testing straightforward.

## Browser support

Summary (details, sources and test evidence: **[docs/compatibility.md](docs/compatibility.md)**):

| Browser | Saves via | Notes |
| --- | --- | --- |
| Safari on iOS / iPadOS | Share sheet → Save Video / Save Image | `share()` with files since iOS 14 (MDN); one-tap needs the file loaded before the tap |
| Chrome / Edge on Android | Share sheet | Files since Chrome 76 (MDN) |
| Samsung Internet | Share sheet | Files since 11.0 (MDN) |
| Firefox for Android | Download | `share()` exists but cannot share files (MDN) |
| In-app browsers on Android (Instagram, Facebook, ...) | Download | Android WebView has no Web Share API (MDN) |
| Desktop Chrome, Edge, Firefox, Safari | Download (or "Save as" dialog, opt-in) | Share sheet on desktop is opt-in (`shareOnDesktop`) |

## Testing - what has and has not been verified

- **Unit tests** (Vitest + jsdom): 71 tests covering detection for 12 real user agents, the method decision, streaming loads, error mapping, gesture timing, fallbacks, object-URL lifecycle and the React hook.
- **Simulated browser tests** (Playwright 1.64.1): 31 checks in real Chromium, WebKit and Firefox engines, with iPhone and Android **emulation**. They verify module loading, detection, real downloads (file name and bytes), single-transfer previews, gesture timing using each engine's real `navigator.userActivation`, and the demo's own controls. The share sheet itself is **stubbed** - emulators have none (Playwright's WebKit has no Web Share API at all).
- **Real devices: not yet tested for this library.** The approach comes from DownloadPunk, which saves videos this way on iPhone and Android, but this package's code has not run on a physical phone. A checklist is in [docs/testing.md](docs/testing.md).

## Demo

**Hosted:** https://allgucci.github.io/save-to-device/ (GitHub Pages, HTTPS, synthetic test media, sends no data anywhere).

Locally:

```bash
npm install
npm run demo        # http://localhost:5178
```

The demo shows the detected capabilities, loads a sample (FFmpeg test pattern) with progress, previews it from memory and saves it. It can simulate a slow network (to see the "tap again" flow) and copy a test report to the clipboard. Real-phone testing steps: [docs/testing.md](docs/testing.md#testing-on-a-real-phone).

## Server requirements

- Serve the file with the right `Content-Type` (or pass `mimeType`), and ideally `Content-Length` (progress, early size checks).
- Cross-origin files need CORS (`Access-Control-Allow-Origin`), because the file is read with `fetch`.
- Authenticated files: pass headers/credentials via `fetchInit`, or use short-lived signed URLs.

## Status

`0.1.0`. The package is marked `private` and will not be published to npm until it has been tested on physical iPhones and Android phones. Real-device results will be recorded in [docs/compatibility.md](docs/compatibility.md); until then, all browser results are from simulated (emulated) testing.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) - real-device reports are especially welcome (there is an issue template for them). Report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

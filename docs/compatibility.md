# Browser compatibility

Three kinds of evidence, kept separate on purpose:

1. **Documented support** - [MDN browser-compat-data](https://github.com/mdn/browser-compat-data) 8.1.13 (retrieved 2026-12-10). This is what browsers claim to implement.
2. **Simulated** - this repository's Playwright tests in real browser engines with device emulation (`npm run test:browser`, results in `browser-test/results.json`). Engines, not phones.
3. **Real devices** - physical phones. **None tested yet for this library** (see [testing.md](testing.md)).

## Documented support (MDN)

`+` = supported since that version. "No" = not supported. `*` = see notes.

| Feature | Safari iOS | Chrome Android | Samsung Internet | Firefox Android | Android WebView | Chrome | Edge | Safari | Firefox |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `navigator.share()` | 12.2+ | 61+ | 8.0+ | 79+ | No | 128+ | 93+ | 12.1+ | behind a flag |
| `share()` with files | 14+ | 76+ | 11.0+ | No | No | 89+ | 81+ | 14+ | No |
| `navigator.canShare()` | 14+ | 75+ | 11.0+ | 96+ | No | 128+ | 93+ | 14+ | behind a flag |
| `canShare()` with files | 14+ | 76+ | 11.0+ | No | No | 89+ | 81+ | 14+ | No |
| `<a download>` | 13+ | 18+ * | 1.0+ * | 20+ * | 4.4+ * | 14+ * | 18+ * | 10.1+ | 20+ |
| `showSaveFilePicker()` | No | 132+ | 29.0+ | No | 132+ | 86+ | 86+ | No | No |
| `navigator.userActivation` | 16.4+ | 72+ | 11.0+ | 120+ | 72+ | 72+ | 79+ | 16.4+ | 120+ |
| `navigator.deviceMemory` | No | 63+ * | 8.0+ | No | 63+ | 63+ * | 79+ | No | No |
| `connection.saveData` | No | 65+ | 9.0+ | No | 65+ | 65+ | 79+ | No | No |

Notes from MDN:

- `<a download>`: Chromium browsers (Chrome 65+, Edge 79+, Samsung 9.0+, WebView 65+) ignore it for **cross-origin** URLs; Firefox for Android applies the file name only to `blob:` and `data:` URLs. This library always downloads from an in-memory `blob:` URL, so neither limitation applies.
- `deviceMemory` is bucketed (from Chrome 147: 1, 2, 4, 8 on Android; 2-32 on desktop). `autoPrepareLimit` only uses it to lower the automatic loading limit at 2 GB or less.
- `share()` with files only accepts certain file types (per browser); the library therefore asks `canShare()` about the actual MIME type.

### What the library does in each browser

| Browser | `chooseSaveMethod` (video/mp4) | Result for the user |
| --- | --- | --- |
| Safari on iPhone/iPad | `share` | Share sheet with **Save Video** (Photos), Files, AirDrop, apps |
| Chrome/Edge/Samsung on Android | `share` | Share sheet with Photos, Files, apps |
| Firefox for Android | `download` | Downloads folder |
| Android in-app browsers (WebView) | `download` | Download (if the app allows downloads) |
| iOS in-app browsers | whatever `canShare` reports | Not verified; detected as `inAppBrowser` so you can suggest "Open in Safari" |
| Desktop browsers | `download` (`share` with `shareOnDesktop`, `file-picker` with `allowFilePicker`) | Downloads folder, or the chosen location |

## Simulated results (Playwright 1.64.1, 2026-12-10)

Real engines with emulated devices, run on Windows. "Stubbed share" means `navigator.share` was replaced by a recorder that rejects with `NotAllowedError` when the engine reports no active user gesture - the share sheet itself cannot be simulated.

| Configuration | Engine-native share / canShare(video) | Detection | Download (name + bytes) | Share (stubbed): exact file, gesture active | Gesture expired during 6 s load → `needs-another-tap` → shared | Preview from memory, one request |
| --- | --- | --- | --- | --- | --- | --- |
| Chromium desktop | yes / yes (Windows share) | desktop | pass | - | - | pass |
| Chromium + Pixel 7 emulation | yes / yes | android | - | pass | pass | pass |
| WebKit + iPhone 15 emulation | **no / no** (Playwright WebKit has no Web Share) | ios | - | pass | pass | pass |
| WebKit desktop | no / no | desktop | pass | - | - | pass |
| Firefox desktop | no / no | desktop | pass | - | - | pass |

What this does **not** show: the real iOS/Android share sheets, whether "Save Video" appears for a given file, Photos/gallery behaviour, memory limits on phones, or the real gesture timeout on iOS.

## Real devices

| Device / browser | Status |
| --- | --- |
| iPhone, Safari | Not tested with this library |
| iPhone, installed PWA | Not tested with this library |
| Android, Chrome | Not tested with this library |
| Android, Samsung Internet | Not tested with this library |
| Android, Firefox | Not tested with this library |

Background: the library generalises code from DownloadPunk, whose production PWA saves MP4 videos through the same share-sheet flow on iPhone and Android. That is field experience with the original code, not a test of this package. Use the checklist in [testing.md](testing.md) and record results here.

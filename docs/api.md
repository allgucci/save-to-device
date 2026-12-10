# API reference

All exports are ES modules with TypeScript types. Functions that read browser globals accept an optional `env: { navigator?, window?, document? }` (`SaveEnvironment`); omit it in normal use.

```ts
import { createMediaSaver, detectCapabilities, /* ... */ } from 'save-to-device';
import { useMediaSaver } from 'save-to-device/react';
```

## createMediaSaver(options): MediaSaver

One saver per file. Chooses the method once, loads on demand, saves, cleans up.

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `url` | `string \| URL` | required | Same-origin, or cross-origin with CORS. |
| `fileName` | `string` | required | Name shown in the share sheet / used for downloads (sanitised). |
| `mimeType` | `string` | required | e.g. `video/mp4`, `image/jpeg`. Decides whether the share sheet accepts the file. |
| `method` | `'auto' \| 'share' \| 'download' \| 'file-picker' \| 'none'` | `'auto'` | Force a method. |
| `shareOnDesktop` | `boolean` | `false` | Use the share sheet on desktop too. |
| `allowFilePicker` | `boolean` | `false` | Use `showSaveFilePicker` where available when not sharing. |
| `fallbackToDownload` | `boolean` | `true` | If the browser refuses to share this particular file, download it. |
| `shareTitle` | `string` | - | Title for the share sheet. Only `files` and `title` are ever shared. |
| `maxBytes` | `number` | - | Refuse larger files (`too-large`). |
| `expectedBytes` | `number` | - | Progress total when there is no `Content-Length`. |
| `fetchInit` | `RequestInit` (no `signal`) | - | Headers, credentials, cache, referrer policy. |
| `fetch` | `typeof fetch` | global | Custom fetch (instrumentation, tests). |
| `progressIntervalBytes` | `number` | 262144 | Progress event granularity. |
| `capabilities` | `Capabilities` | detected | Reuse a detection result. |
| `env` | `SaveEnvironment` | globals | See above. |

`MediaSaver`:

| Member | Description |
| --- | --- |
| `method` | `'share' \| 'download' \| 'file-picker' \| 'none'` |
| `capabilities` | The `Capabilities` used. |
| `getState()` | `{ status: 'idle' }`, `{ status: 'loading', loaded, total? }`, `{ status: 'ready', file }`, `{ status: 'error', error: MediaSaveError }`. Same object until it changes. |
| `subscribe(listener)` | Called on every state change; returns an unsubscribe function. |
| `prepare()` | Loads the file into memory. Idempotent; concurrent calls share one request. Rejects with `MediaSaveError`. |
| `getObjectUrl()` | Object URL of the loaded file (created once) for previews; `undefined` until ready. |
| `save()` | Saves. **Call it directly in a click/tap handler.** Resolves with `SaveResult`; never rejects. |
| `release()` | Aborts loading, drops the file, revokes the object URL. The saver can be prepared again. |

`SaveResult = { outcome, method, error? }` with `outcome`:

| Outcome | When |
| --- | --- |
| `shared` | Share sheet completed (the chosen action is not reported). |
| `cancelled` | Share sheet or save dialog dismissed. |
| `needs-another-tap` | `NotAllowedError`: the tap expired while loading. The file is ready; the next tap shares. |
| `download-started` | Handed to the download manager (completion is not reported). |
| `saved` | Written via the save dialog. |
| `unsupported` | No method available, or sharing refused with `fallbackToDownload: false`. |
| `failed` | Load error (`MediaSaveError`) or another browser error. |

## Detection

### detectCapabilities(env?): Capabilities

| Field | Type | Notes |
| --- | --- | --- |
| `platform` | `'ios' \| 'android' \| 'desktop' \| 'unknown'` | iPadOS (desktop user agent + touch) counts as `ios`. |
| `standalone` | `boolean` | Installed home-screen app. |
| `secureContext` | `boolean` | Web Share needs HTTPS or localhost. |
| `inAppBrowser` | `'instagram' \| 'facebook' \| 'tiktok' \| 'snapchat' \| 'x' \| 'line' \| 'wechat' \| 'android-webview' \| null` | Best-effort, from the user agent. |
| `shareApi` | `boolean` | `navigator.share` exists. |
| `canShareFiles(mimeType, fileName?)` | `boolean` | Asks `navigator.canShare` about a one-byte probe file. |
| `anchorDownload` | `boolean` | `<a download>` supported. |
| `saveFilePicker` | `boolean` | `showSaveFilePicker` exists. |
| `userActivationApi` | `boolean` | `navigator.userActivation` exists. |
| `deviceMemoryGb` | `number \| undefined` | Chromium only, bucketed. |
| `saveData` | `boolean` | Data Saver (Chromium only). |

### chooseSaveMethod(caps, { mimeType, fileName?, shareOnDesktop?, allowFilePicker? }): SaveMethod

Phones that can share the type → `share`; else `file-picker` if allowed and available; else `download`; else `none`.

### detectPlatform(env?), detectInAppBrowser(env?), canShareFileType(mimeType, fileName?, env?), extensionFor(mimeType)

Building blocks used by `detectCapabilities`.

## Loading

### loadFile(url, options?): Promise\<File\>

Streams into a `File`. Options: `fileName`, `mimeType`, `maxBytes`, `expectedBytes`, `signal`, `onProgress({ loaded, total? })`, `progressIntervalBytes`, `fetchInit`, `fetch`.

Name resolution: `fileName` → `Content-Disposition` (`filename*` then `filename`) → last URL path segment → `download.<ext>`; always sanitised. Type: `mimeType` → `Content-Type` (parameters removed) → `application/octet-stream`.

Errors (`MediaSaveError.code`): `http-error` (`status` set), `too-large` (from `Content-Length` before reading, or while streaming), `network`, `aborted`.

### sanitizeFileName(name, fallbackExt?)

Removes path separators, reserved and control characters, trims dots/spaces, limits to 200 characters.

## Saving

### shareFile(file, { title?, env? }): Promise\<ShareResult\>

`outcome`: `shared`, `cancelled` (AbortError), `needs-user-gesture` (NotAllowedError), `unsupported` (no API, `canShare` false, DataError/TypeError), `failed`. Calls `navigator.share` synchronously.

### downloadFile(file, fileName, env?)

Temporary `blob:` URL + hidden `<a download>`; the URL is revoked after `DOWNLOAD_URL_LIFETIME_MS` (60 s). Throws `MediaSaveError('unsupported')` without a document.

### pickSaveTarget(fileName, mimeType, env?): Promise\<{ write(file) } | null\>

Opens `showSaveFilePicker` (call during a gesture); `null` when cancelled. `write()` aborts the writable on failure.

## Memory

### autoPrepareLimit(preferredLimitBytes, caps): number | null

`null` under Data Saver; `min(preferred, 50 MB)` when `deviceMemoryGb <= 2`; otherwise `preferred`. Constants: `LOW_MEMORY_GB`, `LOW_MEMORY_LIMIT_BYTES`.

## Messages

### describeSaveResult(result, platform, overrides?): string | null

Default English text (`DEFAULT_MESSAGES`), platform-specific keys first (`'shared.ios'`, then `'shared'`). `null` means "show nothing" (e.g. `cancelled`). Pass `overrides` to translate or reword.

## React: useMediaSaver(options | null)

`save-to-device/react` (React 18+ as an optional peer dependency).

Options: everything from `createMediaSaver`, plus `autoPrepareMaxBytes` (load automatically when `expectedBytes` is within `autoPrepareLimit(autoPrepareMaxBytes, caps)`).

Returns `{ state, method, capabilities, objectUrl, prepare, save, release }`. A new saver is created when `url`, `fileName`, `mimeType` or `method` change; the old one is released. Unmounting releases. Works under `StrictMode`.

## Errors

`MediaSaveError extends Error` with `code: 'http-error' | 'too-large' | 'aborted' | 'network' | 'unsupported'` and optional `status`; `isMediaSaveError(err)`.

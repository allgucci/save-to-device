# Changelog

## 0.1.0 - unreleased

First version, extracted and generalised from DownloadPunk's PWA saving code.

- `createMediaSaver`: capability-based method choice (share sheet on iOS/Android, download elsewhere, optional "Save as" dialog), streaming load with progress and size limit, gesture-safe `save()`, `needs-another-tap` handling, download fallback, preview object URL, `release()`.
- Building blocks: `detectCapabilities`, `chooseSaveMethod`, `loadFile`, `shareFile`, `downloadFile`, `pickSaveTarget`, `autoPrepareLimit`, `describeSaveResult`.
- React hook `useMediaSaver` (`save-to-device/react`).
- Unit tests (Vitest), simulated browser tests (Playwright: Chromium, WebKit, Firefox with device emulation), demo app.
- Not yet tested on real devices.

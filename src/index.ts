export {
  canShareFileType,
  chooseSaveMethod,
  detectCapabilities,
  detectInAppBrowser,
  detectPlatform,
  extensionFor,
  type Capabilities,
  type ChooseMethodOptions,
  type InAppBrowser,
  type Platform,
  type SaveMethod,
} from './detect.js';
export { DOWNLOAD_URL_LIFETIME_MS, downloadFile, pickSaveTarget, type PickedFileTarget } from './download.js';
export type { SaveEnvironment } from './env.js';
export { isMediaSaveError, MediaSaveError, type MediaSaveErrorCode } from './errors.js';
export { loadFile, sanitizeFileName, type LoadOptions, type LoadProgress } from './load.js';
export { autoPrepareLimit, LOW_MEMORY_GB, LOW_MEMORY_LIMIT_BYTES } from './memory.js';
export { DEFAULT_MESSAGES, describeSaveResult, type MessageKey, type Messages } from './messages.js';
export { createMediaSaver, type MediaSaver, type MediaSaverOptions, type SaveOutcome, type SaveResult, type SaverState } from './saver.js';
export { shareFile, type ShareFileOptions, type ShareOutcome, type ShareResult } from './share.js';
